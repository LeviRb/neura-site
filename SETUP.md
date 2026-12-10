# Configuração do backend da Neura AI (Supabase + Claude)

O site continua estático (GitHub Pages). Login, dados, anexos e a IA rodam no Supabase.

1. **Crie um projeto** em https://supabase.com (plano gratuito serve).
2. **Banco:** em *SQL Editor*, cole e rode `supabase/schema.sql` (tabelas, RLS, funções de estatística e buckets).
3. **Chaves públicas:** em *Project Settings › API*, copie a *Project URL* e a *anon public key* para `pag/config.js`.
   A anon key pode ficar no frontend: o acesso é limitado pelas políticas RLS. **Nunca** use a `service_role` no site.
4. **Autenticação:** em *Authentication › URL Configuration*, defina *Site URL* = `https://levirb.github.io/neura-site/pag/painel.html`
   e adicione em *Redirect URLs*: `https://levirb.github.io/neura-site/pag/*` e `http://localhost:5510/pag/*`.
5. **IA (Edge Function):** sem `ANTHROPIC_API_KEY` a função roda em modo demonstração (respostas programadas, salvas no banco). com a Supabase CLI instalada:
   ```
   supabase login
   supabase link --project-ref SEU_PROJECT_REF
   supabase secrets set ANTHROPIC_API_KEY=sua_chave ALLOWED_ORIGIN=https://levirb.github.io
   supabase functions deploy chat
   ```
   A chave da Anthropic (console.anthropic.com › API Keys) fica só nos *secrets* do Supabase.
6. **Administrador:** depois de criar sua conta no site, rode no SQL Editor:
   `update profiles set role = 'admin' where id = (select id from auth.users where email = 'seu@email.com');`

## O que depende de cada serviço
- Supabase Auth: login, cadastro, recuperação de senha, sessões, troca de e-mail.
- Postgres + RLS: conversas, pastas, favoritos, mensagens, feedback, memória, estatísticas.
- Storage: anexos (privados por usuário, até 10 MB) e fotos de perfil (até 2 MB).
- Edge Function `chat` + Claude (`claude-opus-5-5`): respostas, roteamento entre agentes e leitura de imagens, PDF e texto/CSV/JSON.
  DOCX e XLSX são aceitos e armazenados; a extração de conteúdo desses formatos ainda não foi implementada.
