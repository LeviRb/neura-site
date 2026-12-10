const views = ['overview','agents','dashboard','chat','activity','settings','memory','profile','admin'];
const labels = {overview:'Visão geral',agents:'Meus agentes',dashboard:'Dashboard e dados',activity:'Histórico de atividades',settings:'Configurações',chat:'Central de comando',memory:'Memória',profile:'Meu perfil',admin:'Administração'};
const navButtons = document.querySelectorAll('.nav-item');
function showView(name){
  views.forEach(v => { const el=document.getElementById(v+'-view'); if(el) el.hidden=v!==name; });
  navButtons.forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  document.getElementById('breadcrumb-current').textContent=t(labels[name]||'Visão geral');
  window.scrollTo({top:0,behavior:'smooth'});
}
navButtons.forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));
document.querySelectorAll('.agent-card[data-agent] .agent-open').forEach(b=>b.addEventListener('click',()=>openChat(b.closest('.agent-card').dataset.agent)));
document.querySelectorAll('[data-chat]').forEach(b=>b.addEventListener('click',()=>openChat({marketing:'marketing',financeiro:'finance','operações':'operations'}[b.dataset.chat])));
/* ---------- Dashboard interativo (dados ilustrativos) ---------- */
const PERIODS={};
const SERIES_NAMES=['Marketing','Financeiro','Operações'];
const SERIES_COLORS=['var(--mkt)','var(--fin)','var(--ops)'];
const visible=[true,true,true];
let period='7';
const fmt=n=>n.toLocaleString(locale());
const chartArea=document.getElementById('chart-area'),chartY=document.getElementById('chart-y'),tooltip=document.getElementById('chart-tooltip');
function niceMax(v){const raw=v/4,mag=10**Math.floor(Math.log10(raw)),n=raw/mag;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*mag*4;}
function renderDashboard(){
  if(!chartArea)return;
  const d=PERIODS[period];if(!d)return;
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
document.querySelectorAll('[data-period]').forEach(b=>b.addEventListener('click',()=>{period=b.dataset.period;document.querySelectorAll('[data-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));loadDashboard();}));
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
  if(changed){const bc=document.getElementById('breadcrumb-current');bc.textContent=retranslate(bc.textContent);}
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
  applySettings();saveSettingsRemote(s);flash(t('Alterações salvas.'));
});
document.getElementById('reset-settings')?.addEventListener('click',()=>{settings={...DEFAULTS};try{localStorage.removeItem('neura-settings');}catch(e){}fillForm();applySettings();flash(t('Configurações restauradas para o padrão.'));});
// Idioma muda na hora, sem precisar salvar o restante do formulário
document.getElementById('set-lang')?.addEventListener('change',e=>{
  settings.lang=e.target.value;
  try{const saved=JSON.parse(localStorage.getItem('neura-settings')||'{}');saved.lang=settings.lang;localStorage.setItem('neura-settings',JSON.stringify(saved));}catch(err){}
  applySettings();flash(t('Idioma atualizado.'));
});
fillForm();applySettings();
