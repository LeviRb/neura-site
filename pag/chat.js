/* Central de comando: conversas reais via Supabase + Edge Function "chat" */
const AGENT_NAMES={auto:'Neura · Assistente central',central:'Neura · Assistente central',marketing:'Agente de Marketing',finance:'Agente Financeiro',operations:'Agente de Operações'};
const SUGGEST={auto:['Prepare um resumo da empresa','Crie uma campanha e estime o orçamento','Mapeie os gargalos do nosso processo de vendas'],marketing:['Crie 5 ideias de posts para o Instagram','Monte um calendário de conteúdo do mês','Escreva um e-mail de lançamento'],finance:['Monte um modelo de fluxo de caixa','Como reduzir custos fixos?','Crie um relatório de indicadores mensais'],operations:['Mapeie nosso processo de atendimento','Sugira automações para tarefas repetitivas','Crie um checklist de onboarding']};
const $=id=>document.getElementById(id);
const msgs=$('chat-messages'),input=$('chat-input'),convList=$('conv-list');
let convs=[],folders=[],current=null,controller=null,pending=[];

/* Markdown seguro: escapa HTML e depois aplica a formatação */
function md(src){
  const blocks=[];let s=esc(src).replace(/```(\w*)\n?([\s\S]*?)```/g,(_,l,c)=>{blocks.push(`<div class="code"><button class="copy-code" type="button">Copiar</button><pre><code>${c.replace(/\n$/,'')}</code></pre></div>`);return `\u0000${blocks.length-1}\u0000`;});
  const inline=t=>t.replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/(^|\W)\*([^*\n]+)\*/g,'$1<em>$2</em>');
  const out=[];let list=null;
  for(const line of s.split('\n')){
    const m=line.match(/^\s*([-*]|\d+\.)\s+(.*)/),hd=line.match(/^(#{1,4})\s+(.*)/);
    if(m){const tag=/\d/.test(m[1])?'ol':'ul';if(list!==tag){if(list)out.push(`</${list}>`);out.push(`<${tag}>`);list=tag;}out.push(`<li>${inline(m[2])}</li>`);continue;}
    if(list){out.push(`</${list}>`);list=null;}
    if(hd)out.push(`<h${Math.min(hd[1].length+2,6)}>${inline(hd[2])}</h${Math.min(hd[1].length+2,6)}>`);
    else if(/^\u0000\d+\u0000$/.test(line.trim()))out.push(line.trim());
    else if(line.trim())out.push(`<p>${inline(line)}</p>`);
  }
  if(list)out.push(`</${list}>`);
  return out.join('').replace(/\u0000(\d+)\u0000/g,(_,i)=>blocks[i]);
}
const spark='<div class="message-avatar"><svg class="i"><use href="#i-spark"/></svg></div>';
function bubble(m){
  const el=document.createElement('div');el.className='message '+m.role+(m.status&&m.status!=='done'?' '+m.status:'');
  if(m.role==='user'){
    const files=(m.attachments||[]).map(f=>`<span class="file-chip">📎 ${esc(f.name)}</span>`).join('');
    el.innerHTML=`<div><span class="message-name">Você</span><p></p>${files}</div>`;el.querySelector('p').textContent=m.content;return el;}
  el.innerHTML=`${spark}<div><span class="message-name">${esc(AGENT_NAMES[m.agent]||AGENT_NAMES.central)}</span><div class="md">${md(m.content)}</div>
    <div class="msg-actions"${m.id?'':' hidden'}><button type="button" data-act="copy" title="Copiar"><svg class="i"><use href="#i-copy"/></svg></button>
    <button type="button" data-act="up" title="Útil"><svg class="i"><use href="#i-like"/></svg></button><button type="button" data-act="down" class="down" title="Não ajudou"><svg class="i"><use href="#i-like"/></svg></button>
    ${m.status==='stopped'?'<small>Geração interrompida</small>':''}</div></div>`;
  el.dataset.id=m.id||'';el._raw=m.content;return el;
}
function scrollEnd(){msgs.scrollTop=msgs.scrollHeight;}
function setAgentLabel(a){$('chat-agent-name').textContent=AGENT_NAMES[a]||AGENT_NAMES.central;const box=$('chat-agent');box.classList.remove('switched');void box.offsetWidth;box.classList.add('switched');}
function renderSuggestions(){const box=$('chat-suggestions');box.innerHTML='';if(msgs.querySelector('.message'))return;(SUGGEST[$('agent-pick').value]||SUGGEST.auto).forEach(s=>{const b=document.createElement('button');b.type='button';b.textContent=s;b.onclick=()=>send(s);box.appendChild(b);});}
function empty(){msgs.innerHTML=`<div class="empty-chat">${spark}<div><strong>Como posso ajudar hoje?</strong><p>Escolha um agente ou deixe a Neura direcionar sua solicitação para o setor certo.</p></div></div>`;renderSuggestions();}

/* Histórico */
function group(d){const day=864e5,diff=(Date.now()-new Date(d))/day,today=new Date().setHours(0,0,0,0);if(new Date(d)>=today)return 'Hoje';if(new Date(d)>=today-day)return 'Ontem';return diff<7?'Últimos 7 dias':diff<30?'Últimos 30 dias':'Mais antigas';}
function renderList(){
  const q=norm($('conv-search').value.trim()),f=$('conv-filter').value;
  const items=convs.filter(c=>(!q||norm(c.title).includes(q))&&(f==='all'||(f==='fav'?c.favorite:c.folder_id===f)));
  convList.innerHTML=items.length?'':`<p class="empty-state">${q?'Nenhuma conversa encontrada.':'Nenhuma conversa ainda.'}</p>`;
  let last='';items.forEach(c=>{const g=group(c.updated_at);if(g!==last){convList.insertAdjacentHTML('beforeend',`<div class="conv-group">${g}</div>`);last=g;}
    const b=document.createElement('button');b.className='conv-item'+(current?.id===c.id?' active':'');b.innerHTML=`${c.favorite?'<span class="fav">★</span>':''}<span>${esc(c.title)}</span>`;b.onclick=()=>openConv(c.id);convList.appendChild(b);});
}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
async function loadConvs(){
  const [c,f]=await Promise.all([sb.from('conversations').select('id,title,agent,favorite,folder_id,updated_at').order('updated_at',{ascending:false}).limit(200),sb.from('folders').select('id,name').order('name')]);
  convs=c.data||[];folders=f.data||[];
  const opts=folders.map(x=>`<option value="${x.id}">📁 ${esc(x.name)}</option>`).join('');
  $('conv-filter').innerHTML=`<option value="all">Todas</option><option value="fav">Favoritas</option>${opts}`;
  $('conv-folder').innerHTML=`<option value="">Sem pasta</option>${opts}`;renderList();
}
function headerFor(c){$('conv-title').textContent=c?c.title:'Nova conversa';['conv-fav','conv-folder','conv-rename','conv-delete'].forEach(id=>$(id).hidden=!c);
  if(c){$('conv-fav').classList.toggle('on',c.favorite);$('conv-folder').value=c.folder_id||'';$('agent-pick').value=c.agent==='central'?'auto':c.agent;}}
async function openConv(id){
  current=convs.find(c=>c.id===id)||null;headerFor(current);renderList();msgs.innerHTML='<p class="empty-state">Carregando…</p>';
  const {data,error}=await sb.from('messages').select('id,role,agent,content,attachments,status').eq('conversation_id',id).order('created_at');
  if(error){msgs.innerHTML='<p class="empty-state error">Não foi possível carregar a conversa.</p>';return;}
  msgs.innerHTML='';data.forEach(m=>msgs.appendChild(bubble(m)));const lastA=[...data].reverse().find(m=>m.role==='assistant');setAgentLabel(lastA?.agent||'central');renderSuggestions();scrollEnd();
}
function newChat(){current=null;headerFor(null);empty();renderList();setAgentLabel($('agent-pick').value);input.focus();}
function openChat(agent){showView('chat');if(agent)$('agent-pick').value=agent;if(!current)newChat();else setAgentLabel(agent);input.focus();}

/* Envio com streaming e botão de parar */
const ERRORS={rate_limited:'Muitas mensagens em sequência. Aguarde um minuto.',agent_paused:'Esse agente está pausado nas Configurações.',message_too_long:'Mensagem muito longa (máx. 8.000 caracteres).',ai_unavailable:'O serviço de IA não respondeu. Tente novamente.',unauthorized:'Sessão expirada. Entre novamente.'};
function busy(on){$('send-btn').hidden=on;$('stop-btn').hidden=!on;input.disabled=on;}
async function send(text){
  text=(text??input.value).trim();if((!text&&!pending.length)||controller)return;
  if(!current)msgs.innerHTML='';$('chat-suggestions').innerHTML='';
  busy(true);input.value='';autosize();
  let attachments=[];
  try{attachments=await uploadPending();}catch(e){busy(false);toastMsg('Falha ao enviar anexo: '+e.message);return;}
  msgs.appendChild(bubble({role:'user',content:text||'(anexo)',attachments}));
  const reply=bubble({role:'assistant',agent:$('agent-pick').value,content:''});reply.classList.add('streaming');reply.querySelector('.md').innerHTML='<p class="typing-dots"><i></i><i></i><i></i></p>';msgs.appendChild(reply);scrollEnd();
  controller=new AbortController();let raw='',meta=null,done=null;
  try{
    const {data:{session}}=await sb.auth.getSession();
    const res=await fetch(`${CFG.supabaseUrl}/functions/v1/chat`,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`,apikey:CFG.supabaseAnonKey},body:JSON.stringify({conversation_id:current?.id,content:text,agent:$('agent-pick').value,attachments})});
    if(!res.ok){const e=await res.json().catch(()=>({}));throw new Error(ERRORS[e.error]||'Não foi possível enviar a mensagem.');}
    const reader=res.body.getReader(),dec=new TextDecoder();let buf='';
    for(;;){const {value,done:end}=await reader.read();if(end)break;buf+=dec.decode(value,{stream:true});
      let i;while((i=buf.indexOf('\n\n'))>=0){const line=buf.slice(0,i).replace(/^data: /,'');buf=buf.slice(i+2);const ev=JSON.parse(line);
        if(ev.type==='meta'){meta=ev;reply.querySelector('.message-name').textContent=AGENT_NAMES[ev.agent]+(ev.team.length>1?' + equipe':'');setAgentLabel(ev.agent);}
        else if(ev.type==='text'){raw+=ev.text;reply.querySelector('.md').innerHTML=md(raw);scrollEnd();}
        else if(ev.type==='error')throw new Error(ERRORS[ev.error]);
        else if(ev.type==='done')done=ev;}}
  }catch(e){
    if(e.name==='AbortError'){reply.classList.add('stopped');}
    else reply.querySelector('.md').insertAdjacentHTML('beforeend',`<p class="error">${esc(e.message)}</p>`);
  }finally{
    controller=null;busy(false);reply.classList.remove('streaming');reply._raw=raw;
    if(!raw)reply.querySelector('.typing-dots')?.remove();
    if(done?.message_id){reply.dataset.id=done.message_id;reply.querySelector('.msg-actions').hidden=false;}
    if(meta){await loadConvs();if(!current||current.id!==meta.conversation_id){current=convs.find(c=>c.id===meta.conversation_id)||null;headerFor(current);renderList();}
      if(reply.classList.contains('stopped')&&!done)setTimeout(()=>current&&openConv(current.id),1200);}
    input.focus();window.refreshStats?.();
  }
}
$('chat-form').addEventListener('submit',e=>{e.preventDefault();send();});
$('stop-btn').onclick=()=>controller?.abort();
function autosize(){input.style.height='auto';input.style.height=Math.min(input.scrollHeight,200)+'px';}
input.addEventListener('input',autosize);
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send();}});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();showView('chat');$('conv-search').focus();}
  else if(e.altKey&&e.key.toLowerCase()==='n'){e.preventDefault();showView('chat');newChat();}
  else if(e.key==='Escape'&&controller)controller.abort();
});

/* Ações da conversa */
$('new-chat').onclick=newChat;
$('conv-search').addEventListener('input',renderList);$('conv-filter').addEventListener('change',renderList);
$('agent-pick').addEventListener('change',()=>{setAgentLabel($('agent-pick').value);renderSuggestions();});
async function patchConv(p){const {error}=await sb.from('conversations').update(p).eq('id',current.id);if(error)return toastMsg('Não foi possível atualizar.');Object.assign(current,p);headerFor(current);renderList();}
$('conv-fav').onclick=()=>patchConv({favorite:!current.favorite});
$('conv-folder').onchange=e=>patchConv({folder_id:e.target.value||null});
$('conv-rename').onclick=()=>{const n=prompt('Novo nome da conversa:',current.title);if(n&&n.trim())patchConv({title:n.trim().slice(0,120)});};
$('conv-delete').onclick=async()=>{if(!confirm('Excluir esta conversa e todas as mensagens? Essa ação não pode ser desfeita.'))return;const {error}=await sb.from('conversations').delete().eq('id',current.id);if(error)return toastMsg('Não foi possível excluir.');convs=convs.filter(c=>c.id!==current.id);newChat();};
$('new-folder').onclick=async()=>{const n=prompt('Nome da pasta:');if(!n||!n.trim())return;const {error}=await sb.from('folders').insert({name:n.trim().slice(0,60)});if(error)return toastMsg('Não foi possível criar a pasta.');loadConvs();};

/* Copiar e feedback */
msgs.addEventListener('click',async e=>{
  const cc=e.target.closest('.copy-code');if(cc){navigator.clipboard.writeText(cc.nextElementSibling.textContent);cc.textContent='Copiado!';setTimeout(()=>cc.textContent='Copiar',1500);return;}
  const b=e.target.closest('[data-act]');if(!b)return;const msg=b.closest('.message');
  if(b.dataset.act==='copy'){navigator.clipboard.writeText(msg._raw||msg.querySelector('.md').innerText);b.classList.add('on');setTimeout(()=>b.classList.remove('on'),1200);return;}
  const vote=b.dataset.act==='up'?1:-1;
  msg.querySelectorAll('[data-act=up],[data-act=down]').forEach(x=>x.classList.toggle('on',x===b));
  await saveFeedback(msg.dataset.id,{vote});
  if(!msg.querySelector('.fb-form')){msg.querySelector('.msg-actions').insertAdjacentHTML('afterend',`<form class="fb-form"><div class="stars">${[1,2,3,4,5].map(n=>`<button type="button" data-star="${n}" aria-label="${n} estrelas">★</button>`).join('')}</div><input name="reason" maxlength="1000" placeholder="${vote>0?'O que funcionou bem? (opcional)':'O que faltou? (opcional)'}"><button class="ghost-button" type="submit">Enviar</button></form>`);}
});
msgs.addEventListener('submit',async e=>{const f=e.target.closest('.fb-form');if(!f)return;e.preventDefault();const msg=f.closest('.message');
  await saveFeedback(msg.dataset.id,{rating:+f.dataset.rating||null,reason:f.reason.value.trim()||null});f.outerHTML='<small class="fb-thanks">Obrigado pelo feedback!</small>';});
msgs.addEventListener('click',e=>{const s=e.target.closest('[data-star]');if(!s)return;const f=s.closest('.fb-form');f.dataset.rating=s.dataset.star;f.querySelectorAll('[data-star]').forEach(x=>x.classList.toggle('on',+x.dataset.star<=+s.dataset.star));});
async function saveFeedback(id,p){if(!id)return;const {data:{user}}=await sb.auth.getUser();const {error}=await sb.from('feedback').upsert({message_id:id,user_id:user.id,...p},{onConflict:'message_id,user_id'});if(error)toastMsg('Não foi possível salvar o feedback.');}

/* Anexos com prévia antes do envio */
const MAX_FILE=10*1024*1024;
$('attach').onclick=()=>$('file-input').click();
$('file-input').onchange=e=>{[...e.target.files].forEach(f=>{if(f.size>MAX_FILE)return toastMsg(`"${f.name}" passa de 10 MB.`);if(pending.length<5)pending.push(f);});e.target.value='';renderPreviews();};
function renderPreviews(){const box=$('file-previews');box.innerHTML='';pending.forEach((f,i)=>{const d=document.createElement('div');d.className='file-preview';
  d.innerHTML=(f.type.startsWith('image/')?`<img alt="" src="${URL.createObjectURL(f)}">`:'<span>📄</span>')+`<small>${esc(f.name)}<br>${(f.size/1024).toFixed(0)} KB</small><button type="button" aria-label="Remover">✕</button>`;
  d.querySelector('button').onclick=()=>{pending.splice(i,1);renderPreviews();};box.appendChild(d);});}
async function uploadPending(){
  if(!pending.length)return [];const {data:{user}}=await sb.auth.getUser();const out=[];
  for(const f of pending){const path=`${user.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]/g,'_')}`;const {error}=await sb.storage.from('attachments').upload(path,f,{contentType:f.type});if(error)throw error;out.push({path,name:f.name,type:f.type,size:f.size});}
  pending=[];renderPreviews();return out;
}
function toastMsg(t){const el=$('toast');el.textContent=t;el.classList.add('show');clearTimeout(toastMsg.t);toastMsg.t=setTimeout(()=>el.classList.remove('show'),3500);}

/* Atalhos da visão geral */
$('quick-form').addEventListener('submit',e=>{e.preventDefault();const v=$('quick-input').value.trim();if(!v)return;$('quick-input').value='';openChat();newChat();send(v);});
document.querySelectorAll('#quick-suggestions button').forEach(b=>b.onclick=()=>{openChat();newChat();send(b.textContent);});
$('new-task').onclick=()=>{openChat();newChat();};
