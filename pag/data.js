/* Sessão, perfil, memória, painel de desempenho e admin — tudo do banco (RLS) */
const SECTORS=['marketing','finance','operations'];
let me=null,profile=null;
const ago=d=>{const m=Math.round((Date.now()-new Date(d))/6e4);return m<1?'agora':m<60?`há ${m} min`:m<1440?`há ${Math.round(m/60)} h`:new Date(d).toLocaleDateString(locale());};
function saveSettingsRemote(s){if(me)sb.from('profiles').update({settings:{...profile?.settings,...s},full_name:s.admin||profile?.full_name}).eq('id',me.id).then(({error})=>error&&toastMsg('Configurações salvas só neste navegador.'));}

async function boot(){
  const session=await requireSession();if(!session)return;me=session.user;
  const {data}=await sb.from('profiles').select('full_name,avatar_url,role,settings').eq('id',me.id).single();profile=data||{settings:{}};
  Object.assign(settings,profile.settings||{});if(profile.full_name)settings.admin=profile.full_name;settings.email=me.email;settings.lang=langCode(settings.lang);
  fillForm();applySettings();setAvatar();
  document.querySelector('[data-view=admin]').hidden=profile.role!=='admin';
  $('use-memory').checked=settings.useMemory!==false;
  document.body.classList.remove('auth-pending');
  newChat();loadConvs();loadDashboard();loadOverview();loadMemories();fillProfile();
}
function setAvatar(){document.querySelectorAll('.profile-avatar,.top-avatar').forEach(a=>{if(profile.avatar_url){a.style.backgroundImage=`url("${profile.avatar_url}")`;a.classList.add('has-photo');}});}

/* Painel de desempenho: agregados reais da função my_stats */
const BUCKETS={7:[7,1],30:[6,5],90:[9,10]};
async function loadDashboard(){
  const days=+period,{data,error}=await sb.rpc('my_stats',{days});
  const note=$('dash-note');note.hidden=!error&&data.total>0;
  note.textContent=error?'Não foi possível carregar os dados agora.':'Ainda não há respostas neste período. Converse com os agentes para gerar indicadores.';
  if(error)return;
  const [n,size]=BUCKETS[days],series=SECTORS.map(()=>Array(n).fill(0)),labels=[];
  const start=new Date();start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
  for(let i=0;i<n;i++){const d=new Date(start);d.setDate(d.getDate()+i*size);labels.push(d.toLocaleDateString(locale(),size===1?{weekday:'short'}:{day:'2-digit',month:'2-digit'}));}
  data.daily.forEach(r=>{const s=SECTORS.indexOf(r.agent);if(s<0)return;const idx=Math.min(n-1,Math.floor((new Date(r.day+'T00:00')-start)/864e5/size));if(idx>=0)series[s][idx]+=r.n;});
  const rated=data.likes+data.dislikes,delta=data.previous?Math.round((data.total-data.previous)/data.previous*100):null;
  PERIODS[period]={label:`Últimos ${days} dias`,cmp:`vs. ${days} dias anteriores`,labels,series,delta:delta===null?'—':(delta>=0?'+':'')+delta+'%',rate:rated?Math.round(data.likes/rated*1000)/10:0,hours:data.avg_latency_ms?(data.avg_latency_ms/1000).toFixed(1)+'s':'—'};
  renderDashboard();
  $('m-total').textContent=fmt(data.total);
  if(!rated)$('m-rate').textContent='—';
}
async function loadOverview(){
  const {data}=await sb.rpc('my_stats',{days:30});
  if(data){$('o-total').textContent=fmt(data.total);$('o-conv').textContent=fmt(data.conversations);const r=data.likes+data.dislikes;$('o-rate').textContent=r?Math.round(data.likes/r*100)+'%':'—';$('o-rate-bar').style.width=(r?data.likes/r*100:0)+'%';}
  const {data:rows}=await sb.from('messages').select('agent,content,created_at,status,conversation_id').eq('role','assistant').order('created_at',{ascending:false}).limit(30);
  const html=(rows||[]).map(m=>{const a=SECTORS.includes(m.agent)?m.agent:null;return `<button class="activity-item" data-conv="${m.conversation_id}"><div class="activity-icon ${a||'central'}-icon"><svg class="i"><use href="#i-${a||'spark'}"/></svg></div><div><strong>${esc(AGENT_NAMES[m.agent]||AGENT_NAMES.central)}</strong><p>${esc(m.content.replace(/[#*`]/g,'').slice(0,90))}</p><small>${ago(m.created_at)}</small></div><span class="${m.status==='done'?'done':'review'}">${m.status==='done'?'Concluído':m.status==='stopped'?'Interrompido':'Erro'}</span></button>`;});
  const emptyMsg='<p class="empty-state">Nenhuma atividade ainda. Envie sua primeira solicitação.</p>';
  $('recent-activity').innerHTML=html.slice(0,3).join('')||emptyMsg;$('full-activity').innerHTML=html.join('')||emptyMsg;
  SECTORS.forEach(a=>{const last=(rows||[]).find(m=>m.agent===a);const el=document.querySelector(`.agent-card[data-agent=${a}] .agent-task strong`);if(el)el.textContent=last?`${last.content.replace(/[#*`]/g,'').slice(0,50)}… · ${ago(last.created_at)}`:'Sem atividade ainda';});
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-conv]');if(b){showView('chat');loadConvs().then(()=>openConv(b.dataset.conv));}});
window.refreshStats=()=>{loadDashboard();loadOverview();};

/* Memória do usuário */
async function loadMemories(){
  const {data,error}=await sb.from('memories').select('id,content').order('created_at');const ul=$('memory-list');
  if(error){ul.innerHTML='<li class="empty-state error">Não foi possível carregar.</li>';return;}
  ul.innerHTML=data.length?'':'<li class="empty-state">Nenhuma memória salva.</li>';
  data.forEach(m=>{const li=document.createElement('li');li.innerHTML=`<span></span><button class="ghost-button" data-edit>Editar</button><button class="ghost-button danger" data-del>Excluir</button>`;li.firstChild.textContent=m.content;
    li.querySelector('[data-edit]').onclick=async()=>{const v=prompt('Editar memória:',m.content);if(v&&v.trim()){await sb.from('memories').update({content:v.trim().slice(0,500)}).eq('id',m.id);loadMemories();}};
    li.querySelector('[data-del]').onclick=async()=>{if(confirm('Excluir esta memória?')){await sb.from('memories').delete().eq('id',m.id);loadMemories();}};ul.appendChild(li);});
}
$('memory-form').addEventListener('submit',async e=>{e.preventDefault();const v=$('memory-input').value.trim();if(!v)return;const {error}=await sb.from('memories').insert({content:v});if(error)return toastMsg('Não foi possível salvar.');$('memory-input').value='';loadMemories();});
$('use-memory').addEventListener('change',e=>{settings.useMemory=e.target.checked;saveSettingsRemote({useMemory:e.target.checked});});

/* Perfil */
function fillProfile(){$('pf-name').value=profile.full_name||'';$('pf-email').value=me.email;const a=$('avatar-preview');a.textContent=initials(profile.full_name||me.email);if(profile.avatar_url){a.style.backgroundImage=`url("${profile.avatar_url}")`;a.classList.add('has-photo');}}
const pmsg=(id,t,err)=>{$(id).textContent=t;$(id).classList.toggle('error',!!err);};
$('profile-form').addEventListener('submit',async e=>{e.preventDefault();const name=$('pf-name').value.trim(),email=$('pf-email').value.trim();
  if(!name)return pmsg('pf-msg','Informe seu nome.',true);
  const {error}=await sb.from('profiles').update({full_name:name}).eq('id',me.id);if(error)return pmsg('pf-msg','Não foi possível salvar.',true);
  profile.full_name=settings.admin=name;applySettings();
  if(email!==me.email){const r=await sb.auth.updateUser({email});if(r.error)return pmsg('pf-msg',r.error.message,true);return pmsg('pf-msg','Confirme a troca pelo link enviado ao novo e-mail.');}
  pmsg('pf-msg','Perfil atualizado.');});
$('avatar-input').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;if(f.size>2*1024*1024)return pmsg('pf-msg','A foto deve ter até 2 MB.',true);
  const path=`${me.id}/avatar-${Date.now()}`;const up=await sb.storage.from('avatars').upload(path,f,{contentType:f.type,upsert:true});if(up.error)return pmsg('pf-msg','Falha no envio da foto.',true);
  profile.avatar_url=sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;await sb.from('profiles').update({avatar_url:profile.avatar_url}).eq('id',me.id);setAvatar();fillProfile();pmsg('pf-msg','Foto atualizada.');});
$('password-form').addEventListener('submit',async e=>{e.preventDefault();const p=$('pf-pass').value;if(p.length<8)return pmsg('pw-msg','Mínimo de 8 caracteres.',true);const r=await sb.auth.updateUser({password:p});pmsg('pw-msg',r.error?r.error.message:'Senha alterada.',!!r.error);$('pf-pass').value='';});
$('logout').onclick=()=>sb.auth.signOut();
$('logout-all').onclick=()=>sb.auth.signOut({scope:'global'});

/* Administração (a função no banco recusa quem não é admin) */
document.querySelector('[data-view=admin]').addEventListener('click',async()=>{
  const {data,error}=await sb.rpc('admin_stats',{days:30});if(error){$('admin-cards').innerHTML='<p class="empty-state error">Acesso negado ou indisponível.</p>';return;}
  const r=data.likes+data.dislikes,card=(l,v)=>`<article class="summary-card"><div class="summary-top"><span>${l}</span></div><strong>${v}</strong></article>`;
  $('admin-cards').innerHTML=card('Usuários',data.users)+card('Respostas (30d)',data.messages)+card('Aprovação',r?Math.round(data.likes/r*100)+'%':'—')+card('Nota média',data.avg_rating??'—');
  $('admin-agents').innerHTML=data.by_agent.map(a=>`<div class="admin-row"><strong>${esc(AGENT_NAMES[a.agent]||a.agent)}</strong><span>👍 ${a.likes} · 👎 ${a.dislikes} · ★ ${a.rating??'—'}</span></div>`).join('')||'<p class="empty-state">Sem avaliações.</p>';
  $('admin-reasons').innerHTML=data.reasons.map(x=>`<div class="admin-row"><span>${x.vote>0?'👍':x.vote<0?'👎':'★'}</span><p>${esc(x.reason)}</p></div>`).join('')||'<p class="empty-state">Sem comentários.</p>';
  $('admin-top').innerHTML=data.top.map(x=>`<div class="admin-row"><strong>${esc(AGENT_NAMES[x.agent]||'Neura')} · 👍 ${x.likes}${x.rating?' · ★ '+x.rating:''}</strong><p>${esc(x.content)}</p></div>`).join('')||'<p class="empty-state">Ainda não há respostas aprovadas.</p>';
});
boot();
