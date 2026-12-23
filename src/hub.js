import { connect } from './discord-ready.js';
import { DiscordSDK } from '@discord/embedded-app-sdk';

const select = selector => document.querySelector(selector);
const menu = select('main');
const bar = select('nav');
const status = select('#status');
const retry = select('#retry');
let sdk;
const web=window.top===window && location.origin==='https://atelierdepeluches.com';
function showMenu() {
  status.textContent=web?'Elige una actividad para abrirla en la web':'Elige una actividad';
  select('form').hidden=select('section').hidden=select('#external').hidden=false;
}

let phase;
async function step(label,run,ms=12000) {
  phase=label;
  status.textContent=label+'…';
  let timer;
  try {
    return await Promise.race([run(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('timeout')),ms);
    })]);
  } finally { clearTimeout(timer); }
}
async function start() {
  if (web) return showMenu();
  phase='Abre Cami desde una actividad de Discord';
  const clientId=/^(\d{17,20})\.discordsays\.com$/.exec(location.hostname)?.[1];
  if (!clientId || window.parent===window) throw new Error();
  phase='Discord no proporcionó los datos necesarios para abrir la actividad';
  sdk=new DiscordSDK(clientId,{disableConsoleLogOverride:true});
  try {
    await connect(sdk,text=>{status.textContent=text;});
  } catch (error) {
    phase=error.message;
    throw error;
  }
  await step('Comprobando la aplicación de Cami',async()=>{
    const config=await fetch('/api/cine/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (!config.ok || (await config.json()).clientId!==clientId) throw new Error();
  });
  const {code}=await step('Esperando autorización',()=>sdk.commands.authorize({
    client_id:clientId,response_type:'code',scope:['identify'],prompt:'none',state:crypto.randomUUID()
  }),90000);
  const {access_token}=await step('Validando tu cuenta',async()=>{
    const login=await fetch('/api/cine/login',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),
      credentials:'include',signal:AbortSignal.timeout(23000)
    });
    const data=await login.json();
    if (!login.ok || !data.access_token) {
      phase='Validando tu cuenta · '+(data.stage || 'HTTP '+login.status);
      throw new Error();
    }
    return data;
  },25000);
  await step('Confirmando con Discord',()=>sdk.commands.authenticate({access_token}),20000);
  await step('Comprobando sesión',async()=>{
    const session=await fetch('/api/session?check=1',{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (session.status===401) phase='El navegador no conservó la sesión de la actividad';
    if (!session.ok || !(await session.json()).active) throw new Error();
  });
  showMenu();
}

select('#external').onclick=async()=>{
  try {
    const url='https://www.roblox.com/es/games/118284977239117/Atelier-de-Peluches';
    if (web) return location.assign(url);
    await sdk.commands.openExternalLink({url});
  } catch { status.textContent='No se pudo abrir Roblox.'; }
};
for (const button of document.querySelectorAll('[data-game]')) {
  button.onclick=()=>openGame(button);
}
select('form').onsubmit=event=>{
  event.preventDefault();
  try {
    const url=new URL(select('input').value.trim());
    const code=url.searchParams.get('sala');
    const mode=url.searchParams.get('modo');
    const button=[...document.querySelectorAll('[data-game]')].find(b=>b.dataset.game===mode);
    if (url.origin!=='https://atelierdepeluches.com' || url.pathname!=='/juegos' ||
        !button || mode==='cine' || !code || !/^[A-Za-z0-9_-]{12}$/.test(code)) throw new Error();
    openGame(button,code);
  } catch { status.textContent='Pega un enlace de partida del Atelier compatible con Discord.'; }
};
function openGame(button,code) {
  const game=button.dataset.game;
  const frame=document.createElement('iframe');
  frame.title=button.childNodes[1].textContent;
  frame.allow='fullscreen; autoplay; clipboard-write';
  frame.src=game==='cine'?'/cine':'/juegos?modo='+game+(code?'&sala='+code:'');
  if (web) return location.assign(frame.src);
  select('nav strong').textContent=frame.title;
  menu.hidden=true;
  bar.hidden=false;
  document.body.append(frame);
  select('#home').onclick=()=>{
    frame.remove();
    bar.hidden=true;
    menu.hidden=false;
    button.focus();
  };
}
retry.onclick=()=>location.reload();
start().catch(error=>{
  const reason=error?.message==='timeout'?'Tiempo agotado':'No se pudo entrar';
  const detail=Number.isInteger(error?.code)?' · Discord '+error.code:'';
  status.textContent=reason+' · '+phase+detail;
  retry.hidden=false;
});
