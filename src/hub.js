import { DiscordSDK } from '@discord/embedded-app-sdk';

const select = selector => document.querySelector(selector);
const menu = select('main');
const bar = select('nav');
const status = select('#status');
const retry = select('#retry');
let sdk;

async function start() {
  const config = await fetch('/api/cine/config');
  const {clientId} = await config.json();
  if (location.hostname !== clientId+'.discordsays.com') throw new Error('Discord');
  sdk = new DiscordSDK(clientId);
  await sdk.ready();
  const {code} = await sdk.commands.authorize({client_id:clientId,response_type:'code',scope:['identify']});
  const login = await fetch('/api/cine/login',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})
  });
  if (!login.ok) throw new Error('Acceso');
  const {access_token} = await login.json();
  await sdk.commands.authenticate({access_token});
  const session = await fetch('/api/session',{cache:'no-store'});
  if (!session.ok || !(await session.json()).user) throw new Error('Sesión');
  status.textContent='Elige una actividad';
  select('form').hidden=select('section').hidden=select('#external').hidden=false;
}

select('#external').onclick=async()=>{
  try {
    await sdk.commands.openExternalLink({url:'https://www.roblox.com/es/games/118284977239117/Atelier-de-Peluches'});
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
start().catch(()=>{
  status.textContent='Abre la actividad en Discord y autoriza el acceso con tu cuenta del Atelier.';
  retry.hidden=false;
});
