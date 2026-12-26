
const $ = id => document.getElementById(id);
const video = $('film');
const embedded = location.hostname.endsWith('.discordsays.com');
if (embedded) {
  document.body.classList.add('embedded');
  const back=document.createElement('button');
  back.textContent='‹ Juegos';
  back.onclick=()=>window.frameElement?.leaveGame?.();
  document.querySelector('.bar').prepend(back);
  let hideTimer;
  function revealControls(){
    clearTimeout(hideTimer);
    document.body.classList.remove('quiet');
    if (!video.paused) hideTimer=setTimeout(()=>document.body.classList.add('quiet'),3000);
  }
  for (const event of ['pointermove','pointerdown','keydown']) document.addEventListener(event,revealControls);
  video.addEventListener('playing',revealControls);
  video.addEventListener('pause',revealControls);
}
const clock = seconds => new Date(Math.max(0,seconds)*1000).toISOString().slice(11,19);
let state, manager=false, selected, lastList, sampledAt, busy=false, polling=false, sequence=0, upload;
const message = text => { $('notice').textContent=text; };
async function api(path, options={}) {
  const r = await fetch('/api/cine/'+path, {cache:'no-store', signal:AbortSignal.timeout(10000), ...options});
  const data = await r.json().catch(()=>null);
  if (!r.ok || !data) {
    const err = new Error(data?.error || 'Error de conexión. Inténtalo de nuevo.');
    err.status=r.status;
    throw err;
  }
  return data;
}
const post = (path,body) => api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
function button(label, run) {
  const b=document.createElement('button');
  b.type='button';
  b.textContent=label;
  b.onclick=run;
  return b;
}
function row(film, ...buttons) {
  const item=document.createElement('div'), name=document.createElement('span'), actions=document.createElement('div');
  item.className='row';
  name.textContent=film.title+' · '+clock(film.duration);
  actions.className='actions';
  actions.append(...buttons.filter(Boolean));
  item.append(name,actions);
  return item;
}
function renderList() {
  const listKey = JSON.stringify([state.queue,state.library,manager]);
  if (lastList===listKey) return;
  lastList=listKey;
  const upcoming=state.queue.slice(1);
  $('queue').replaceChildren(...upcoming.map((f,i)=>manager ? row(f,
    button('Ver ahora',()=>control('select',f.id)),
    i>0 && button('Subir',()=>control('up',f.id)),
    i+1<upcoming.length && button('Bajar',()=>control('down',f.id)),
    button('Quitar',()=>control('remove',f.id))) : row(f)));
  if (!upcoming.length) $('queue').textContent='Sin más vídeos en la cola.';
  if (!manager) return;
  $('library').replaceChildren(...state.library.map(f=>{
    const queued=state.queue.some(item=>item.id===f.id);
    return row(f,queued ? button('Quitar de la cola',()=>control('remove',f.id)) :
      button('Añadir',()=>control('add',f.id)),
      !queued && button('Eliminar',()=>{if(confirm('¿Eliminar «'+f.title+'» de la biblioteca?')) control('delete',f.id);}));
  }));
  if (!state.library.length) $('library').textContent='Sube el primer vídeo para preparar la función.';
}
function target() {
  return Math.min(state.queue[0].duration,state.position+(state.playing?(performance.now()-sampledAt)/1000:0));
}
function align() {
  if (!state?.queue.length || video.readyState<1) return;
  const delta=target()-video.currentTime;
  if (!video.seeking && Math.abs(delta)>(state.playing?1:0.15)) video.currentTime=target();
  video.playbackRate=state.playing && Math.abs(delta)>.15 ? 1+Math.sign(delta)*.04 : 1;
  if (!state.playing) {video.pause(); $('join').hidden=true;}
  else if (video.paused && !video.ended && $('join').hidden) {
    video.play().catch(e=>{if(e.name==='NotAllowedError') $('join').hidden=false;});
  }
}
function display() {
  const film=state.queue[0];
  $('status').textContent=film ? state.playing?'● En vivo':'En pausa' : 'Sala abierta';
  $('title').textContent=film?.title || 'Cartelera';
  $('empty').textContent='Esperando al equipo del Atelier';
  $('play').textContent=state.playing?'Pausar':'Reproducir';
  $('controls').hidden=!manager || !film;
  $('curtain').hidden=!!film;
  video.hidden=!film;
  if (selected!==film?.id) {
    selected=film?.id;
    $('join').hidden=true;
    video.pause();
    if (selected) video.src='/api/cine/media?id='+selected;
    else video.removeAttribute('src');
    video.load();
  }
  if (film) $('seek').max=film.duration;
  if (video.error && film) $('problem').textContent='No se pudo reproducir el vídeo. Revisa la conexión y el códec.';
  align();
  renderList();
}
async function refresh(manage=false) {
  if (polling && !manage) return;
  const n=++sequence, start=performance.now();
  polling=true;
  try {
    const result=await api(manage?'manager':'state');
    if (n!==sequence) return;
    sampledAt=(start+performance.now())/2;
    if (manage) {
      manager=true;
      document.body.classList.add('manager');
      $('booth').hidden=$('back').hidden=false;
      if (result.pending && !upload) {
        message('Subida en curso · '+result.pending.title);
        $('cancel').hidden=false;
      }
    }
    state={...result,library:result.library??state?.library,pending:manage?result.pending:state?.pending};
    $('problem').textContent='';
    display();
  } catch(e) {
    if (manage && e.status===403) {
      manager=false;
      document.body.classList.remove('manager');
      $('booth').hidden=$('controls').hidden=$('back').hidden=true;
      lastList=null;
      if (state) renderList();
      return;
    }
    $('status').textContent='Reconectando…';
    $('problem').textContent=e.message;
    if (e.status===401) {
      $('login').hidden=embedded;
      $('empty').textContent='Se necesita una sesión de Discord';
      $('status').textContent='Sin sesión';
      video.pause();
      return;
    }
  } finally {if(n===sequence) polling=false;}
}
async function control(type,id,position) {
  if (busy || !manager) return;
  busy=true;
  try { await post('control',{type,id,position,revision:state.revision}); message(''); }
  catch(e) {message(e.message);}
  finally {busy=false; await refresh(true);}
}
$('file').onchange=()=>{ $('name').value=($('file').files[0]?.name || '').replace(/\.[^.]+$/,'').slice(0,100); };
async function durationOf(file) {
  const probe=document.createElement('video');
  probe.preload='metadata';
  const url=URL.createObjectURL(file);
  try {
    return await new Promise((resolve,reject)=>{
      const error=()=>reject(new Error('No se pudo leer el vídeo. Prueba un MP4 con H.264 y AAC.'));
      probe.onerror=error;
      probe.onloadedmetadata=()=>Number.isFinite(probe.duration)?resolve(probe.duration):error();
      probe.src=url;
    });
  } finally { URL.revokeObjectURL(url); probe.removeAttribute('src'); probe.load(); }
}
$('upload').onsubmit=async e=>{
  e.preventDefault();
  const file=$('file').files[0];
  if (!file || upload) return;
  if (file.size>16*1024**3) return message('El vídeo supera 16 GiB.');
  $('submit').disabled=true;
  $('progress').value=0;
  try {
    const duration=await durationOf(file);
    const {id,partSize}=await post('begin',{title:$('name').value,size:file.size,type:file.type,duration});
    upload={id,controller:new AbortController()};
    const signal=upload.controller.signal;
    $('cancel').hidden=$('progress').hidden=false;
    for (let at=0,part=1;at<file.size;at+=partSize,part++) {
      const chunk=file.slice(at,at+partSize);
      for (let attempt=0;;attempt++) {
        signal.throwIfAborted();
        try {
          message('Subiendo · '+Math.floor(at/file.size*100)+' %');
          await api('part?id='+id+'&part='+part,{method:'POST',body:chunk,signal:AbortSignal.any([signal,AbortSignal.timeout(300000)])});
          break;
        } catch(error) {
          if (signal.aborted || attempt>=3 || [400,401,403,413].includes(error.status)) throw error;
          message('Reintentando la parte '+part+'…');
          await new Promise(r=>setTimeout(r,error.status===429?61000:1500*2**attempt));
        }
      }
      $('progress').value=Math.min(1,(at+partSize)/file.size);
    }
    signal.throwIfAborted();
    await post('finish?id='+id,{});
    $('upload').reset();
    message('Vídeo guardado. Pulsa Añadir para incluirlo en la función.');
  } catch(err) {
    message(upload?.controller.signal.aborted?'Subida cancelada.':err.message);
    if (upload) await post('cancel?id='+upload.id,{}).catch(()=>{});
  } finally {
    upload=null;
    $('submit').disabled=false;
    $('cancel').hidden=$('progress').hidden=true;
    await refresh(true);
  }
};
$('cancel').onclick=async()=>{
  if (upload) return upload.controller.abort();
  if (!state.pending || !confirm('¿Cancelar la subida en curso?')) return;
  try {await post('cancel?id='+state.pending.id,{}); $('cancel').hidden=true; message('Subida cancelada.');}
  catch(e) {message(e.message);}
  await refresh(true);
};
$('play').onclick=()=>control(state.playing?'pause':'play');
$('next').onclick=()=>control('next');
$('end').onclick=()=>{if(confirm('¿Vaciar la cola y terminar la función? Los vídeos seguirán en la biblioteca.')) control('end');};
$('seek').onchange=()=>control('seek',null,Math.min(Number($('seek').value),state.queue[0].duration-.01));
$('join').onclick=()=>{video.play().then(()=>{$('join').hidden=true;align();}).catch(()=>{$('problem').textContent='Activa el audio para continuar.';});};
video.onloadedmetadata=align;
video.volume=Number($('volume').value);
$('volume').oninput=e=>{video.volume=Number(e.target.value);};
const mobileCinema = embedded && window.frameElement?.cinemaLandscape;
$('full').onclick=async()=>{
  if (mobileCinema) return theater(!document.body.classList.contains('wide'));
  if (document.body.classList.contains('wide')) return theater(false);
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await $('screen').requestFullscreen();
    else if (video.webkitEnterFullscreen && !video.hidden) video.webkitEnterFullscreen();
    else theater(true);
  } catch { theater(true); }
};
function theater(on) {
  if (mobileCinema) {
    document.body.classList.toggle('landscape-film',on);
    mobileCinema(on);
  }
  document.body.classList.toggle('wide',on);
  $('full').textContent=on?'Salir de pantalla completa':'Pantalla completa';
}
document.addEventListener('keydown',e=>{if(e.key==='Escape') theater(false);});
window.addEventListener('pagehide',()=>theater(false));
document.addEventListener('fullscreenchange',async()=>{
  if (!matchMedia('(pointer:coarse)').matches || !screen.orientation) return;
  try {
    if (document.fullscreenElement===$('screen')) await screen.orientation.lock('landscape');
    else screen.orientation.unlock();
  } catch { /* Native fullscreen may manage orientation itself. */ }
});
setInterval(()=>{
  const film=state?.queue[0];
  $('time').textContent=film?clock(target())+' / '+clock(film.duration):'';
  if (film && !$('seek').matches(':active')) $('seek').value=target();
},500);
async function start() {
  if (!embedded) await refresh(true);
  await refresh();
  setInterval(()=>refresh(),2000);
  setInterval(()=>{if(manager && !upload && !polling && !busy) refresh(true);},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh();});
}
start().catch(()=>{$('empty').textContent='No se pudo entrar'; $('problem').textContent='Vuelve a abrir Cine desde Discord y autoriza el acceso con tu cuenta del Atelier.';});
