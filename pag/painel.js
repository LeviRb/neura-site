const views = ['overview','agents','dashboard','activity','settings'];
const labels = {overview:'Visão geral',agents:'Meus agentes',dashboard:'Dashboard e dados',activity:'Histórico de atividades',settings:'Configurações'};
const navButtons = document.querySelectorAll('.nav-item');
function showView(name){
  views.forEach(v => { const el=document.getElementById(v+'-view'); if(el) el.hidden=v!==name; });
  navButtons.forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  document.getElementById('breadcrumb-current').textContent=t(labels[name]||'Visão geral');
  window.scrollTo({top:0,behavior:'smooth'});
}
navButtons.forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));
document.querySelectorAll('.agent-card[data-agent] .agent-open').forEach(b=>b.addEventListener('click',()=>{const agent=b.closest('.agent-card').querySelector('h3').textContent;showView('overview');document.getElementById('chat-input').value=t('Preciso de ajuda do {agent}: ',{agent});document.getElementById('chat-input').focus();}));
document.querySelectorAll('[data-chat]').forEach(b=>b.addEventListener('click',()=>{showView('overview');document.getElementById('chat-input').value=t('Tenho uma solicitação para o setor de {s}: ',{s:t(b.dataset.chat)});document.getElementById('chat-input').focus();}));
const form=document.getElementById('chat-form'), input=document.getElementById('chat-input'), messages=document.getElementById('chat-messages');
function sendMessage(value){
  const text=value.trim(); if(!text)return;
  const user=document.createElement('div');user.className='message user';user.innerHTML='<div><span class="message-name">Você</span><p></p></div>';user.querySelector('p').textContent=text;messages.appendChild(user);
  const spark='<div class="message-avatar"><svg class="i"><use href="#i-spark"/></svg></div>';
  const typing=document.createElement('div');typing.className='message assistant typing';typing.setAttribute('aria-label',t('Neura está digitando'));typing.innerHTML=spark+'<div><span class="message-name">'+currentAgent()+'</span><p class="typing-dots"><i></i><i></i><i></i></p></div>';messages.appendChild(typing);
  const answer=buildReply(text);
  const reply=document.createElement('div');reply.className='message assistant';reply.innerHTML=spark+'<div><span class="message-name"></span></div>';
  const body=reply.lastElementChild;
  answer.parts.forEach(part=>{
    if(Array.isArray(part)){const ul=document.createElement('ul');part.forEach(x=>{const li=document.createElement('li');li.textContent=t(x);ul.appendChild(li);});body.appendChild(ul);}
    else{const p=document.createElement('p');p.textContent=t(part);body.appendChild(p);}
  });
  setTimeout(()=>{if(answer.agent)setAgent(answer.agent);reply.querySelector('.message-name').textContent=currentAgent();typing.replaceWith(reply);messages.scrollTop=messages.scrollHeight;},700+Math.min(text.length*8,900));
  messages.querySelector('.suggestions')?.remove();input.value='';messages.scrollTop=messages.scrollHeight;
}
// Destaca o agente que está atendendo na central de comando
const agentName=document.getElementById('chat-agent-name');
function currentAgent(){return agentName?.textContent||t('Neura · Assistente central');}
function setAgent(name){if(!agentName)return;agentName.textContent=name;const box=document.getElementById('chat-agent');box.classList.remove('switched');void box.offsetWidth;box.classList.add('switched');}
document.querySelectorAll('.agent-card[data-agent] .agent-open').forEach(b=>b.addEventListener('click',()=>setAgent(b.closest('.agent-card').querySelector('h3').textContent)));
document.querySelectorAll('[data-chat]').forEach(b=>b.addEventListener('click',()=>setAgent(b.closest('.agent-card').querySelector('h3').textContent)));
form.addEventListener('submit',e=>{e.preventDefault();sendMessage(input.value)});
document.querySelectorAll('.suggestions button').forEach(b=>b.addEventListener('click',()=>sendMessage(b.textContent)));
document.getElementById('new-task').addEventListener('click',()=>{input.focus();document.querySelector('.chat-panel').scrollIntoView({behavior:'smooth',block:'center'});});

/* ---------- Respostas do chat (demonstração, sem IA conectada) ---------- */
const AGENTS={central:'Neura · Assistente central',marketing:'Agente de Marketing',finance:'Agente Financeiro',operations:'Agente de Operações'};
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const pick=arr=>arr[Math.floor(Math.random()*arr.length)];
const firstName=()=>(settings.admin||'Levi').split(' ')[0];
const INTENTS=[
  {keys:['oi','ola','bom dia','boa tarde','boa noite','e ai','tudo bem','hi','hello','hey','good morning','good afternoon','good evening','hola','buenos dias','buenas tardes','buenas noches'],reply:()=>({parts:[t(pick(['Olá, {name}! Tudo pronto por aqui. Quer começar por um resumo da empresa ou por uma tarefa específica?','Oi, {name}! Seus três agentes estão online. Me diga o que precisa e eu encaminho para o setor certo.']),{name:firstName()})]})},
  {keys:['obrigad','valeu','perfeito','otimo','thank','thanks','great','gracias','perfecto'],reply:()=>({parts:[pick(['Por nada! Se precisar de mais alguma coisa, é só pedir.','Disponha! Continuo por aqui acompanhando as tarefas.'])]})},
  {keys:['o que voce faz','como funciona','ajuda','pode fazer','help','what can you','how does','ayuda','que puedes','como funciona'],reply:()=>({parts:['Posso ajudar com três frentes:',['Marketing: ideias de conteúdo, campanhas e análise de redes sociais.','Financeiro: relatórios, indicadores e organização de custos.','Operações: mapeamento de processos, prazos e gargalos.'],'Escreva sua solicitação e eu direciono para o agente responsável.']})},
  {keys:['resumo','resuma','visao geral','panorama','empresa','summary','summarize','overview','company','resumen','resume'],reply:()=>({parts:[t('Aqui está um resumo da {company} nesta semana:',{company:settings.company||'Acme Company'}),['128 tarefas concluídas, 18,4% a mais que no mês passado.','42h30 de trabalho poupadas pela equipe de agentes.','76% dos processos mapeados já estão automatizados.','1 item de Operações aguardando sua revisão.'],'Quer que eu detalhe algum desses pontos?']})},
  {keys:['tarefa','pendente','pendencia','prioridade','analise','task','pending','priorit','analyze','analyse','tarea','analiza'],reply:()=>({parts:['Analisei as tarefas em andamento:',['Concluídas hoje: 3 (Marketing, Financeiro e Operações).','Aguardando revisão: "2 etapas otimizáveis" no fluxo de Operações.','Próxima entrega: calendário de conteúdo da semana que vem.'],'Sugiro começar pela revisão de Operações, que está bloqueando a próxima etapa.']})},
  {keys:['campanha','marketing','post','rede social','redes sociais','conteudo','instagram','anuncio','lancamento','publico','campaign','social','content','advert','launch','campana','contenido','publicacion'],agent:'marketing',reply:()=>({parts:['Montei uma proposta inicial de campanha:',['Objetivo: aumentar o reconhecimento da marca em 30 dias.','Canais: Instagram, LinkedIn e e-mail para a base atual.','Conteúdo: 3 posts por semana + 1 vídeo curto com bastidores.','Métrica principal: alcance e taxa de cliques.'],pick(['Quer que eu escreva os textos dos primeiros posts?','Posso montar o calendário dia a dia, se quiser.'])]})},
  {keys:['financ','relatorio','custo','despesa','receita','orcamento','caixa','fatura','lucro','gasto','finance','report','cost','expense','revenue','budget','cash','invoice','profit','spend','finanza','informe','costo','ingreso','presupuesto'],agent:'finance',reply:()=>({parts:['Preparei um panorama financeiro (dados ilustrativos):',['Receita do mês: dentro da meta, com leve alta em relação ao anterior.','Maiores despesas: folha, ferramentas e marketing.','Ponto de atenção: assinaturas de software sem uso há 60 dias.'],pick(['Posso gerar o relatório completo em formato de tabela.','Quer que eu sugira onde cortar custos primeiro?'])]})},
  {keys:['processo','operac','fluxo','otimiz','prazo','estoque','logistica','gargalo','rotina','produtividade','process','operation','workflow','optimi','deadline','stock','inventory','bottleneck','proceso','operacion','flujo','plazo','inventario'],agent:'operations',reply:()=>({parts:['Revisei os processos da operação:',['Gargalo principal: aprovação manual de pedidos (média de 2 dias).','Oportunidade: automatizar o envio de confirmações aos clientes.','Etapas redundantes: 2 conferências repetidas no mesmo fluxo.'],'Se aplicarmos essas mudanças, o tempo de ciclo pode cair cerca de 25%.']})},
];
const FALLBACK=[
  x=>({parts:[t('Entendi: "{text}". Vou organizar essa solicitação e direcionar para o setor mais adequado.',{text:x}),'Pode me dar mais detalhes, como prazo e objetivo? Assim a resposta fica mais precisa.']}),
  ()=>({parts:['Boa pergunta! Para te ajudar melhor, me conte se isso envolve marketing, finanças ou operações.','Enquanto isso, já registrei a solicitação no histórico.']}),
  ()=>({parts:['Recebido! Vou quebrar isso em etapas:',['Entender o objetivo e o prazo.','Reunir as informações disponíveis.','Entregar uma proposta para você revisar.'],'Quer acrescentar algum detalhe antes de começarmos?']}),
];
const TONE_END={Formal:'Fico à disposição para os próximos passos.','Descontraído':'Bora? 🚀'};
function buildReply(text){
  const q=norm(text);
  // Setores têm prioridade; saudações por último (ex.: "bom dia, crie uma campanha")
  const order=[...INTENTS.filter(i=>i.agent),...INTENTS.filter(i=>!i.agent).reverse()];
  const intent=order.find(i=>i.keys.some(k=>new RegExp('(^|[^a-z])'+k).test(q)));
  const res=intent?intent.reply():pick(FALLBACK)(text.length>80?text.slice(0,77)+'…':text);
  const active=currentAgent();
  if(intent?.agent){
    const target=t(AGENTS[intent.agent]);
    if(settings[`agent-${intent.agent}`]===false){res.parts=[t('O {agent} está pausado nas configurações. Ative-o para que ele possa assumir essa demanda.',{agent:target})];}
    else if(active!==target){res.agent=target;res.parts.unshift(t('Encaminhei sua solicitação para o {agent}.',{agent:target}));}
  }
  if(TONE_END[settings.tone])res.parts.push(t(TONE_END[settings.tone]));
  return res;
}

/* ---------- Dashboard interativo (dados ilustrativos) ---------- */
const PERIODS={
  7:{label:'Últimos 7 dias',cmp:'vs. 7 dias anteriores',labels:['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],series:[[18,22,16,27,24,19,28],[11,14,19,15,21,12,17],[8,12,10,13,15,9,12]],delta:'+12%',rate:94.2,hours:'42h'},
  30:{label:'Últimos 30 dias',cmp:'vs. 30 dias anteriores',labels:['Sem 1','Sem 2','Sem 3','Sem 4'],series:[[112,128,119,146],[84,92,105,98],[61,72,66,80]],delta:'+8,6%',rate:92.7,hours:'176h'},
  90:{label:'Últimos 90 dias',cmp:'vs. trimestre anterior',labels:['Set','Out','Nov'],series:[[402,455,505],[318,346,379],[228,251,279]],delta:'+21,3%',rate:91.5,hours:'512h'},
};
const SERIES_NAMES=['Marketing','Financeiro','Operações'];
const SERIES_COLORS=['var(--mkt)','var(--fin)','var(--ops)'];
const visible=[true,true,true];
let period='7';
const fmt=n=>n.toLocaleString(locale());
const chartArea=document.getElementById('chart-area'),chartY=document.getElementById('chart-y'),tooltip=document.getElementById('chart-tooltip');
function niceMax(v){const raw=v/4,mag=10**Math.floor(Math.log10(raw)),n=raw/mag;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*mag*4;}
function renderDashboard(){
  if(!chartArea)return;
  const d=PERIODS[period];
  const totals=d.series.map(s=>s.reduce((a,b)=>a+b,0));
  const total=totals.reduce((a,b)=>a+b,0);
  document.getElementById('m-total').textContent=fmt(total);
  document.getElementById('m-total-delta').textContent=d.delta;
  document.querySelector('.m-period').textContent=t(d.cmp);
  document.getElementById('m-rate').textContent=d.rate.toLocaleString(locale())+'%';
  document.getElementById('m-rate-bar').style.width=d.rate+'%';
  document.getElementById('m-hours').textContent=d.hours;
  document.getElementById('chart-period').textContent=t(d.label);
  // Eixo Y e barras
  const max=niceMax(Math.max(1,...d.series.flatMap((s,i)=>visible[i]?s:[0])));
  chartY.innerHTML=[4,3,2,1,0].map(k=>`<span>${fmt(Math.round(max*k/4))}</span>`).join('');
  chartArea.querySelectorAll('.bar-group').forEach(g=>g.remove());
  d.labels.forEach((raw,x)=>{const lab=t(raw);
    const g=document.createElement('div');g.className='bar-group';g.tabIndex=0;g.style.width=(84/d.labels.length)+'%';
    g.setAttribute('aria-label',lab+': '+SERIES_NAMES.map((n,i)=>`${t(n)} ${d.series[i][x]}`).join(', '));
    g.innerHTML='<div class="bar-col">'+d.series.map((s,i)=>`<i style="height:${visible[i]?s[x]/max*100:0}%"></i>`).join('')+`</div><small>${lab}</small>`;
    const show=()=>{
      tooltip.innerHTML=`<strong>${lab}</strong>`+d.series.map((s,i)=>visible[i]?`<span><i style="background:${SERIES_COLORS[i]}"></i>${t(SERIES_NAMES[i])}<b>${fmt(s[x])}</b></span>`:'').join('');
      tooltip.hidden=false;
      const box=document.getElementById('bar-chart').getBoundingClientRect(),r=g.getBoundingClientRect();
      const left=Math.min(Math.max(r.left-box.left+r.width/2,70),box.width-70);
      tooltip.style.left=left+'px';
    };
    g.addEventListener('mouseenter',show);g.addEventListener('focus',show);
    g.addEventListener('mouseleave',()=>tooltip.hidden=true);g.addEventListener('blur',()=>tooltip.hidden=true);
    chartArea.appendChild(g);
  });
  // Donut e distribuição (só séries visíveis)
  const visTotal=totals.reduce((a,v,i)=>a+(visible[i]?v:0),0)||1;
  let acc=0;const stops=[];
  totals.forEach((v,i)=>{if(!visible[i])return;const pct=v/visTotal*100;stops.push(`${SERIES_COLORS[i]} ${acc}% ${acc+pct-.6}%`,`transparent ${acc+pct-.6}% ${acc+pct}%`);acc+=pct;});
  document.getElementById('donut').style.background=stops.length?`conic-gradient(${stops.join(',')})`:'var(--surface-3)';
  document.getElementById('donut-total').textContent=fmt(totals.reduce((a,v,i)=>a+(visible[i]?v:0),0));
  document.getElementById('donut-label').textContent=visible.every(Boolean)?'Total':t('Selecionado');
  document.querySelectorAll('#distribution [data-series]').forEach(b=>{const i=+b.dataset.series;b.querySelector('b').textContent=visible[i]?Math.round(totals[i]/visTotal*100)+'%':'—';b.classList.toggle('off',!visible[i]);b.setAttribute('aria-pressed',String(visible[i]));});
  document.querySelectorAll('.legend-toggle').forEach(b=>b.setAttribute('aria-pressed',String(visible[+b.dataset.series])));
}
document.querySelectorAll('[data-period]').forEach(b=>b.addEventListener('click',()=>{period=b.dataset.period;document.querySelectorAll('[data-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderDashboard();}));
document.querySelectorAll('.legend-toggle,#distribution [data-series]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.series;if(visible[i]&&visible.filter(Boolean).length===1)return;visible[i]=!visible[i];renderDashboard();}));
renderDashboard();

/* ---------- Configurações (salvas neste navegador) ---------- */
const settingsForm=document.getElementById('settings-form');
const DEFAULTS=settingsForm?Object.fromEntries([...settingsForm.elements].filter(e=>e.name).map(e=>[e.name,e.type==='checkbox'?e.checked:e.type==='radio'?(e.checked?e.value:undefined):e.value]).filter(([,v])=>v!==undefined)):{};
let settings={...DEFAULTS};
try{Object.assign(settings,JSON.parse(localStorage.getItem('neura-settings')||'{}'));}catch(e){}
settings.lang=langCode(settings.lang);
function fillForm(){if(!settingsForm)return;[...settingsForm.elements].forEach(e=>{if(!e.name||!(e.name in settings))return;if(e.type==='checkbox')e.checked=!!settings[e.name];else if(e.type==='radio')e.checked=e.value===settings[e.name];else e.value=settings[e.name];});}
function readForm(){const s={};[...settingsForm.elements].forEach(e=>{if(!e.name)return;if(e.type==='checkbox')s[e.name]=e.checked;else if(e.type==='radio'){if(e.checked)s[e.name]=e.value;}else s[e.name]=e.value.trim();});return s;}
const initials=n=>n.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('')||'?';
function applySettings(){
  const changed=setLanguage(settings.lang);
  if(changed){const bc=document.getElementById('breadcrumb-current');bc.textContent=retranslate(bc.textContent);if(agentName)agentName.textContent=retranslate(agentName.textContent);}
  const company=settings.company||'Acme Company',admin=settings.admin||'Levi Bentes';
  document.querySelector('.company-switch strong').textContent=company;
  document.querySelector('.company-avatar').textContent=initials(company);
  const crumb=document.querySelector('.breadcrumb').firstChild;if(crumb)crumb.textContent=company+' ';
  document.querySelector('.profile strong').textContent=admin;
  document.querySelector('.profile small').textContent=settings.role||t('Administrador');
  document.querySelectorAll('.profile-avatar,.top-avatar').forEach(a=>a.textContent=initials(admin));
  const h=new Date().getHours();
  document.querySelector('.welcome-row h1').textContent=`${t(h<12?'Bom dia':h<18?'Boa tarde':'Boa noite')}, ${admin.split(' ')[0]}`;
  const date=new Date().toLocaleDateString(locale(),{weekday:'long',day:'2-digit',month:'long'});
  document.querySelector('.welcome-row .overline').textContent=date;
  const welcome=document.querySelector('#chat-messages .message.assistant p');if(welcome)welcome.textContent=t('Olá, {name}! Sou o ponto de contato entre você e seus agentes. O que precisamos resolver hoje?',{name:admin.split(' ')[0]});
  // Agentes pausados
  let active=0;
  [['marketing','sector-marketing'],['finance','sector-finance'],['operations','sector-operations']].forEach(([key,cls])=>{
    const on=settings[`agent-${key}`]!==false;if(on)active++;
    document.querySelectorAll(`.agent-card.${cls} .agent-status`).forEach(s=>{s.classList.toggle('paused',!on);s.lastChild.textContent=' '+t(on?'Online':'Pausado');});
    document.querySelectorAll(`.expanded .agent-card.${cls} .agent-meta div:nth-child(3) dd`).forEach(dd=>dd.textContent=t(on?'Disponível':'Pausado'));
  });
  const card=document.querySelector('.summary-grid .summary-card strong');if(card)card.innerHTML=`0${active} <small>/ 03</small>`;
  const foot=document.querySelector('.summary-grid .summary-card .summary-foot');if(foot)foot.lastChild.textContent=' '+(active===3?t('Todos trabalhando normalmente'):t(3-active>1?'{n} pausados nas configurações':'{n} pausado nas configurações',{n:3-active}));
  document.querySelector('.nav-count').textContent=active;
  renderDashboard();
}
const feedback=document.getElementById('settings-feedback');
function flash(msg,err){feedback.textContent=msg;feedback.classList.toggle('error',!!err);clearTimeout(flash.t);flash.t=setTimeout(()=>feedback.textContent='',4000);}
settingsForm?.addEventListener('submit',e=>{
  e.preventDefault();
  const s=readForm();
  if(!s.company||!s.admin){flash(t('Preencha o nome da empresa e do administrador.'),true);settingsForm.querySelector(s.company?'#set-admin':'#set-company').focus();return;}
  if(s.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)){flash(t('Digite um e-mail válido, como nome@empresa.com.br.'),true);settingsForm.querySelector('#set-email').focus();return;}
  settings=s;try{localStorage.setItem('neura-settings',JSON.stringify(s));}catch(err){}
  applySettings();flash(t('Alterações salvas neste navegador.'));
});
document.getElementById('reset-settings')?.addEventListener('click',()=>{settings={...DEFAULTS};try{localStorage.removeItem('neura-settings');}catch(e){}fillForm();applySettings();flash(t('Configurações restauradas para o padrão.'));});
// Idioma muda na hora, sem precisar salvar o restante do formulário
document.getElementById('set-lang')?.addEventListener('change',e=>{
  settings.lang=e.target.value;
  try{const saved=JSON.parse(localStorage.getItem('neura-settings')||'{}');saved.lang=settings.lang;localStorage.setItem('neura-settings',JSON.stringify(saved));}catch(err){}
  applySettings();flash(t('Idioma atualizado.'));
});
fillForm();applySettings();
