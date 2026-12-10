/* Cliente Supabase compartilhado e proteção de páginas */
const CFG=window.NEURA_CONFIG||{};
const sb=(CFG.supabaseUrl&&CFG.supabaseAnonKey&&window.supabase)?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey):null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function requireSession(){
  if(!sb){location.replace('login.html?setup=1');return null;}
  const {data:{session}}=await sb.auth.getSession();
  if(!session){location.replace('login.html');return null;}
  sb.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_OUT')location.replace('login.html');});
  return session;
}
