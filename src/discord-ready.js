// DiscordSDK 2.5 selects parent.opener for popouts. A browser tab opened by
// another page can also have an opener. Only switch to a verified Discord host.
const hosts = new Set(['https://discord.com','https://ptb.discord.com','https://canary.discord.com',
  'https://discordapp.com','https://ptb.discordapp.com','https://canary.discordapp.com']);

export async function connect(sdk, progress, timeout=15000) {
  let received=false, readyFrame=false, switched=false;
  const ancestors=Array.from(location.ancestorOrigins || []);
  const parentOrigin=ancestors[0] || (document.referrer && new URL(document.referrer).origin);
  const shell='https://shell.'+sdk.clientId+'.discordsays.com';
  const app='https://'+sdk.clientId+'.discordsays.com';
  const outer=ancestors.at(-1);
  const nested=window.top && window.parent!==window.top && hosts.has(outer);
  const relay=parentOrigin===shell || parentOrigin===app;
  const initialSource=sdk.source;
  const candidates=[];
  if (hosts.has(parentOrigin) || relay) candidates.push([window.parent,parentOrigin]);
  if (nested) candidates.push([window.top,outer]);
  let unexpected=false, malformed=false;
  const context=(sdk.platform==='mobile'?'móvil':'web/PC')+' · '+(relay?'intermediario':nested?'anidado':hosts.has(parentOrigin)?'directo':'sin origen reconocido');
  const timers=[];
  let rejectConnection;
  const failure=new Promise((_,reject)=>{rejectConnection=reject;});
  function observe(event) {
    // The Discord proxy forwards the native shell's messages as same-origin
    // MessageEvents, preserving the parent WindowProxy as their source.
    const forwarded=event.source===window.parent && event.origin===app && relay;
    const direct=hosts.has(event.origin) && (event.source===initialSource ||
      candidates.some(([source,origin])=>event.source===source && origin===event.origin));
    if (!direct && !forwarded) {
      if (event.source===window.parent && Array.isArray(event.data)) unexpected=true;
      return;
    }
    if (!Array.isArray(event.data)) { malformed=true; return; }
    const [op,frame]=event.data;
    received=true;
    if (op===2 || (op===1 && frame?.evt==='ERROR')) {
      const code=op===2 ? frame?.code : frame?.data?.code;
      rejectConnection(Object.assign(new Error('Discord cerró o rechazó la conexión'),{code}));
    }
    if (op===1 && frame?.evt==='READY') {
      readyFrame=true;
      sdk.source=event.source;
      sdk.sourceOrigin=forwarded?parentOrigin:event.origin;
    }
  }
  window.addEventListener('message',observe);
  try {
    for (const [index,delay] of [1800,6000].entries()) {
      timers.push(setTimeout(()=>{
        if (sdk.isReady || readyFrame || typeof sdk.handshake!=='function') return;
        // Only probe known Discord ancestors with the SDK handshake. Bind
        // subsequent OAuth commands to the source that actually replies.
        const target=candidates[Math.min(index,candidates.length-1)];
        if (target && (sdk.source!==target[0] || sdk.sourceOrigin!==target[1])) {
          [sdk.source,sdk.sourceOrigin]=target;
          switched=true;
        }
        progress('Esperando respuesta de Discord · intento '+(index+2)+' de 3…');
        // Re-send only the initial handshake. Never repeat OAuth or create another SDK.
        try { sdk.handshake(); } catch { rejectConnection(new Error('No se pudo contactar con la ventana de Discord')); }
      },delay));
    }
    timers.push(setTimeout(()=>{
      const reason=readyFrame?'D03 · El SDK no reconoció la respuesta READY de Discord':
        received?'D02 · Discord respondió sin completar la conexión':
        unexpected?'D05 · Llegaron mensajes de una ventana no reconocida':
        malformed?'D06 · Discord envió un mensaje con formato inesperado':
        switched?'D04 · La ventana de Discord no respondió tras cambiar de destino':
        'D01 · Discord no respondió a los tres intentos de conexión';
      rejectConnection(new Error(reason+' · '+context));
    },timeout));
    await Promise.race([sdk.ready(),failure]);
  } finally {
    timers.forEach(clearTimeout);
    window.removeEventListener('message',observe);
  }
}
