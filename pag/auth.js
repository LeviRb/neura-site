const f=document.getElementById('auth-form'),msg=document.getElementById('auth-msg'),btn=document.getElementById('auth-submit');
const TXT={login:['Bem-vindo de volta','Entrar'],signup:['Crie sua conta','Criar conta'],recover:['Recuperar senha','Enviar link'],reset:['Defina uma nova senha','Salvar senha']};
let mode='login';
function setMode(m){mode=m;document.getElementById('auth-title').textContent=TXT[m][0];btn.textContent=TXT[m][1];
  f.querySelectorAll('[data-for]').forEach(el=>{el.hidden=!el.dataset.for.split(' ').includes(m);el.querySelector('input')&&(el.querySelector('input').disabled=el.hidden);});
  f.password.autocomplete=m==='login'?'current-password':'new-password';
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.mode===m)));say('');}
function say(t,err){msg.textContent=t;msg.classList.toggle('error',!!err);}
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));
document.getElementById('forgot').onclick=()=>setMode('recover');
document.getElementById('back').onclick=()=>setMode('login');
const ERR={'email rate limit exceeded':'Limite de envio de e-mails atingido. Aguarde alguns minutos e tente de novo.','Invalid login credentials':'E-mail ou senha incorretos.','User already registered':'Este e-mail já está cadastrado.','Email not confirmed':'Confirme seu e-mail antes de entrar.'};
if(!sb){document.getElementById('auth-setup').hidden=false;btn.disabled=true;}
else{
  sb.auth.getSession().then(({data})=>{if(data.session&&!location.hash.includes('type=recovery'))location.replace('painel.html');});
  sb.auth.onAuthStateChange(ev=>{if(ev==='PASSWORD_RECOVERY')setMode('reset');});
}
f.addEventListener('submit',async e=>{
  e.preventDefault();if(!sb)return;
  const email=f.email.value.trim(),password=f.password.value;
  if(mode!=='reset'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return say('Digite um e-mail válido.',true);
  if(mode!=='recover'&&password.length<8)return say('A senha precisa ter pelo menos 8 caracteres.',true);
  btn.disabled=true;btn.classList.add('loading');let r;
  try{
    if(mode==='login')r=await sb.auth.signInWithPassword({email,password});
    else if(mode==='signup')r=await sb.auth.signUp({email,password,options:{data:{full_name:f.name.value.trim()},emailRedirectTo:new URL('painel.html',location.href).href}});
    else if(mode==='recover')r=await sb.auth.resetPasswordForEmail(email,{redirectTo:new URL('login.html',location.href).href});
    else r=await sb.auth.updateUser({password});
  }finally{btn.disabled=false;btn.classList.remove('loading');}
  if(r.error)return say(ERR[r.error.message]||r.error.message,true);
  if(mode==='recover')return say('Se o e-mail existir, você receberá um link para redefinir a senha.');
  if(mode==='signup'&&!r.data.session)return say('Conta criada! Confirme pelo link enviado ao seu e-mail.');
  location.replace('painel.html');
});
setMode('login');
