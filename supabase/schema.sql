-- Neura AI · schema com isolamento por usuário (RLS). Rode no SQL Editor do Supabase.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text check (char_length(full_name) <= 80),
  avatar_url text,
  role text not null default 'member' check (role in ('member','admin')),
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default 'Nova conversa' check (char_length(title) <= 120),
  agent text not null default 'auto' check (agent in ('auto','central','marketing','finance','operations')),
  folder_id uuid references public.folders on delete set null,
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user','assistant')),
  agent text,
  content text not null check (char_length(content) <= 60000),
  attachments jsonb not null default '[]',
  status text not null default 'done' check (status in ('done','stopped','error')),
  tokens_in int, tokens_out int, latency_ms int,
  created_at timestamptz not null default now()
);
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  vote smallint check (vote in (-1,1)),
  rating smallint check (rating between 1 and 5),
  reason text check (char_length(reason) <= 1000),
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at);
create index if not exists messages_user_idx on public.messages (user_id, created_at);
create index if not exists conv_user_idx on public.conversations (user_id, updated_at desc);

-- Perfil criado automaticamente no cadastro
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, left(new.raw_user_meta_data->>'full_name', 80));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- RLS: cada usuário só enxerga e altera os próprios dados
alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.feedback enable row level security;
alter table public.memories enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (full_name, avatar_url, settings) on public.profiles to authenticated; -- role não é editável pelo cliente

drop policy if exists "own folders" on public.folders;
create policy "own folders" on public.folders for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own conversations" on public.conversations;
create policy "own conversations" on public.conversations for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own memories" on public.memories;
create policy "own memories" on public.memories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "read own messages" on public.messages;
create policy "read own messages" on public.messages for select using (user_id = auth.uid());
-- mensagens são gravadas apenas pela Edge Function (service role); o cliente só pode ler e apagar
drop policy if exists "delete own messages" on public.messages;
create policy "delete own messages" on public.messages for delete using (user_id = auth.uid());
drop policy if exists "own feedback" on public.feedback;
create policy "own feedback" on public.feedback for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and m.user_id = auth.uid() and m.role = 'assistant'));

-- Painel de desempenho do próprio usuário (dados reais)
create or replace function public.my_stats(days int default 7) returns json
language sql stable security invoker set search_path = public as $$
  with cur as (select * from messages where user_id = auth.uid() and role = 'assistant' and created_at >= now() - make_interval(days => days)),
       prev as (select count(*) c from messages where user_id = auth.uid() and role = 'assistant'
                and created_at >= now() - make_interval(days => days * 2) and created_at < now() - make_interval(days => days)),
       fb as (select f.vote from feedback f join cur on cur.id = f.message_id)
  select json_build_object(
    'daily', coalesce((select json_agg(json_build_object('day', d, 'agent', agent, 'n', n)) from
              (select date_trunc('day', created_at)::date d, coalesce(agent,'central') agent, count(*) n from cur group by 1,2) x), '[]'),
    'total', (select count(*) from cur),
    'previous', (select c from prev),
    'avg_latency_ms', (select round(avg(latency_ms)) from cur),
    'likes', (select count(*) from fb where vote = 1),
    'dislikes', (select count(*) from fb where vote = -1),
    'conversations', (select count(*) from conversations where user_id = auth.uid())
  );
$$;

-- Estatísticas globais: somente administradores (role definido manualmente no banco)
create or replace function public.admin_stats(days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return json_build_object(
    'users', (select count(*) from profiles),
    'messages', (select count(*) from messages where role = 'assistant' and created_at >= now() - make_interval(days => days)),
    'likes', (select count(*) from feedback where vote = 1 and created_at >= now() - make_interval(days => days)),
    'dislikes', (select count(*) from feedback where vote = -1 and created_at >= now() - make_interval(days => days)),
    'avg_rating', (select round(avg(rating)::numeric, 2) from feedback where rating is not null and created_at >= now() - make_interval(days => days)),
    'by_agent', coalesce((select json_agg(x) from (select coalesce(m.agent,'central') agent, count(*) filter (where f.vote = 1) likes,
                 count(*) filter (where f.vote = -1) dislikes, round(avg(f.rating)::numeric, 2) rating
                 from feedback f join messages m on m.id = f.message_id where f.created_at >= now() - make_interval(days => days) group by 1) x), '[]'),
    'reasons', coalesce((select json_agg(x) from (select reason, vote, created_at from feedback where reason is not null and reason <> ''
                 order by created_at desc limit 10) x), '[]'),
    'top', coalesce((select json_agg(x) from (select m.agent, left(m.content, 280) content, count(*) filter (where f.vote = 1) likes,
                 round(avg(f.rating)::numeric, 1) rating from feedback f join messages m on m.id = f.message_id
                 group by m.id having count(*) filter (where f.vote = 1) > 0 order by 3 desc, 4 desc nulls last limit 5) x), '[]')
  );
end $$;
revoke execute on function public.admin_stats(int) from anon;

-- Storage: anexos privados por usuário e avatares públicos
insert into storage.buckets (id, name, public, file_size_limit) values ('attachments', 'attachments', false, 10485760) on conflict do nothing;
insert into storage.buckets (id, name, public, file_size_limit) values ('avatars', 'avatars', true, 2097152) on conflict do nothing;
drop policy if exists "own attachments" on storage.objects;
create policy "own attachments" on storage.objects for all to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own avatar write" on storage.objects;
create policy "own avatar write" on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
