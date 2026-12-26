import {availableRooms,gameRooms,roomAction,invitationCode} from './activity-lobby.js';
import { connect } from './discord-ready.js';
import { Common, DiscordSDK } from '@discord/embedded-app-sdk';

const select = selector => document.querySelector(selector);
const menu = select('main');
const bar = select('nav');
const status = select('#status');
const retry = select('#retry');
let sdk;
const web=window.top===window && location.origin==='https://atelierdepeluches.com';
function showMenu() {
  status.textContent='';
  select('#game-panel').hidden=true;
  select('h1').hidden=false;
  select('#game-title').hidden=true;
  chosen=null;
  showDirectory();
  select('section').hidden=select('#external').hidden=false;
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
    const check=()=>fetch('/api/session?check=1',{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(4000)});
    let session=await check();
    if (session.status===401) {
      await new Promise(resolve=>setTimeout(resolve,650));
      session=await check();
    }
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
let chosen, refreshTimer, generation=0;
const directory=select('#directory');
const titleOf=button=>button.childNodes[1].textContent;
function stopRefresh() {
  clearInterval(refreshTimer);
  generation++;
}
select('#catalog').onclick=()=>{
  stopRefresh();
  const previous=chosen;
  showMenu();
  previous.focus();
};
for (const button of document.querySelectorAll('[data-game]')) {
  button.onclick=async()=>{
    const game=button.dataset.game;
    if (game==='cine') return openGame(button);
    stopRefresh();
    chosen=button;
    select('section').hidden=select('#external').hidden=true;
    select('#game-panel').hidden=false;
    select('h1').hidden=true;
    select('#game-title').hidden=false;
    select('#game-title').textContent=titleOf(button);
    status.textContent='¿Cómo quieres jugar?';
    directory.hidden=true;
    select('#rooms').replaceChildren();
    select('form').reset();
    select('#invite-error').textContent='';
    select('#settings').open=false;
    select('#title').value='';
    select('#visibility').value='public';
    select('#protect').checked=false;
    select('#password-wrap').hidden=true;
    select('#secret').value='';
    select('#duration').hidden=game!=='draw' || select('#kind').value==='free';
    select('#clips').hidden=game!=='tops';
    select('#drawing').hidden=game!=='draw';
    select('#ranking').hidden=game!=='tops';
    select('#permission').hidden=true;
    select('#create').disabled=select('#settings').hidden=game==='bingo';
    select('#join').focus({preventScroll:true});
    if (game==='bingo') {
      try {
        const access=await fetch('/api/juegos/bingo/permisos',{cache:'no-store',signal:AbortSignal.timeout(8000)});
        const allowed=access.ok && (await access.json()).canCreate===true;
        if (chosen!==button) return;
        select('#create').disabled=select('#settings').hidden=!allowed;
        select('#permission').hidden=allowed;
      } catch { if(chosen===button) status.textContent='No se pudieron consultar tus permisos de Bingo.'; }
    }
  };
}
select('#protect').onchange=()=>{select('#password-wrap').hidden=web || !select('#protect').checked;};
select('#kind').onchange=()=>{select('#duration').hidden=select('#kind').value==='free';};
select('#create').onclick=()=>{
  select('#settings').open=true;
  directory.hidden=true;
  stopRefresh();
  select('#settings').scrollIntoView({block:'nearest'});
};
select('#confirm-create').onclick=()=>{
  if (!web && select('#protect').checked && !select('#secret').reportValidity()) return;
  if (chosen.dataset.game==='tops' && !select('#size').checkValidity()) {
    select('#settings').open=true;
    select('#size').reportValidity();
    return;
  }
  openGame(chosen);
};
select('#join').onclick=()=>showDirectory();
function showDirectory(){
  select('form').hidden=select('#invite-error').hidden=!chosen;
  select('#directory h2').textContent=chosen?'Partidas públicas':'Partidas disponibles';
  select('#rooms').replaceChildren();
  stopRefresh();
  directory.hidden=false;
  select('#settings').open=false;
  refreshRooms();
  refreshTimer=setInterval(()=>{if(!document.hidden && !select('#refresh').disabled) refreshRooms();},10000);
  if (chosen) directory.scrollIntoView({block:'nearest'});
}
select('#refresh').onclick=refreshRooms;
async function refreshRooms() {
  const id=++generation;
  const result=select('#result');
  const list=select('#rooms');
  select('#refresh').disabled=true;
  if(!list.children.length) result.textContent='Buscando partidas…';
  try {
    const response=await fetch('/api/juegos/salas',{cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error();
    const {rooms}=await response.json();
    if(id!==generation) return;
    const visible=chosen?gameRooms(rooms,chosen.dataset.game):availableRooms(rooms);
    result.textContent=visible.length?'':!chosen?'No hay partidas disponibles.':'Todavía no hay partidas públicas de '+titleOf(chosen)+'.';
    list.replaceChildren(...visible.map(room=>{
      const row=document.createElement('div');
      row.className='row room';
      const label=document.createElement('div');
      const button=chosen || select('[data-game="'+room.mode+'"]');
      const game=titleOf(button);
      label.textContent=room.title || game;
      const meta=document.createElement('small');
      meta.textContent=(!chosen && room.title!==game?game+' · ':'')+(room.host || 'Anfitrión ausente')+' · '+room.count+'/'+room.capacity+(room.locked?' · Con contraseña':'');
      label.append(meta);
      const enter=document.createElement('button');
      const action=roomAction(room);
      enter.disabled=action.disabled;
      enter.textContent=action.label;
      enter.onclick=()=>openGame(button,room.code,room.locked);
      row.append(label,enter);
      return row;
    }));
  } catch {
    if(id===generation) result.textContent='No se pudo actualizar la lista. Comprueba tu sesión e inténtalo otra vez.';
  } finally { if(id===generation) select('#refresh').disabled=false; }
}
select('form').onsubmit=event=>{
  event.preventDefault();
  try {
    const code=invitationCode(select('form input').value,chosen.dataset.game);
    select('#invite-error').textContent='';
    openGame(chosen,code);
  } catch {select('#invite-error').textContent='Pega un enlace válido de '+titleOf(chosen)+'.';}
};
function openGame(button,code=null,locked=false) {
  stopRefresh();
  const game=button.dataset.game;
  const frame=document.createElement('iframe');
  frame.title=button.childNodes[1].textContent;
  frame.allow='fullscreen; autoplay; clipboard-write';
  frame.src=game==='cine'?'/cine':'/juegos?modo='+game+(code?'&sala='+code:'');
  if (!web && game!=='cine') {
    // Same-origin, single-use handoff. Avoid depending on iframe storage on iOS.
    const intent={game,code,locked,title:select('#title').value.trim(),
      visibility:select('#visibility').value,protect:!code && select('#protect').checked,
      password:code || !select('#protect').checked?'':select('#secret').value,kind:select('#kind').value,
      seconds:select('#seconds').value,clip:select('#clip').checked,size:select('#size').value};
    select('#secret').value='';
    frame.takeRoom=()=>{ delete frame.takeRoom; return intent; };
  } else if (game!=='cine') {
    // Consume a one-use intent in the same tab. A URL alone cannot create a room.
    const key=crypto.randomUUID();
    try {
      sessionStorage.setItem('atelier:launch',JSON.stringify({key,game,code,locked,expires:Date.now()+30000,
        title:select('#title').value.trim(),visibility:select('#visibility').value,
        seconds:select('#seconds').value,clip:select('#clip').checked,protect:select('#protect').checked,kind:select('#kind').value,size:select('#size').value}));
      frame.src+='#launch='+key;
    } catch { /* The regular room form remains available without storage. */ }
  }
  if (web) return location.assign(frame.src);
  frame.addEventListener('load',()=>{
    try {
      const page=frame.contentWindow;
      if (page.location.pathname==='/juegos' && !page.location.search && game!=='cine') {
        select('#home').click();
      }
    } catch { /* Ignore cross-origin navigations. */ }
  });
  select('nav strong').textContent=frame.title;
  menu.hidden=true;
  bar.hidden=game==='cine';
  frame.className='game-view';
  if (game==='cine' && sdk?.platform==='mobile') {
    const {LANDSCAPE,UNLOCKED}=Common.OrientationLockStateTypeObject;
    let locked=false;
    frame.cinemaLandscape=on=>{
      if (locked===on) return;
      locked=on;
      const orientation=on?LANDSCAPE:UNLOCKED;
      // Older Discord clients can reject rotation. The player also fits portrait viewports.
      sdk.commands.setOrientationLockState({
        lock_state:orientation, grid_lock_state:orientation,
        picture_in_picture_lock_state:UNLOCKED
      }).catch(()=>{});
    };
  }
  frame.entered=()=>{bar.hidden=true;};
  frame.leaveGame=()=>select('#home').click();
  document.body.append(frame);
  select('#home').onclick=()=>{
    frame.cinemaLandscape?.(false);
    frame.remove();
    bar.hidden=true;
    menu.hidden=false;
    showMenu();
    button.focus({preventScroll:true});
  };
}
retry.onclick=()=>location.reload();
start().catch(error=>{
  const reason=error?.message==='timeout'?'Tiempo agotado':'No se pudo entrar';
  const detail=Number.isInteger(error?.code)?' · Discord '+error.code:'';
  status.textContent=reason+' · '+phase+detail;
  retry.hidden=false;
});
