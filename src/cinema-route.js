import { cinemaLogin, cinemaViewer, discordIdentity, atelierOrigin } from './discord.js';
import { bingoPermission as plushmaker } from './bingo-access.js';
import { allowed, network, slowDown } from './traffic.js';

const fail = (error,status=403)=>Response.json({error},{status});
export async function cinemaRoute(request, env, url) {
  // The Activity maps / to atelierdepeluches.com/cine-activity. Only expose the player here.
  const embedded = url.pathname.startsWith('/cine-activity');
  const path = embedded ? url.pathname.slice('/cine-activity'.length) : url.pathname;
  if (embedded && path === '/atelier/fonts/fredoka-600.woff2') return env.ASSETS.fetch(new URL(path,url));
  if (embedded && /^\/cine-static\/(player\.js|player\.css)$/.test(path)) {
    return env.ASSETS.fetch(new URL(path,url));
  }
  if (embedded && (path === '' || path === '/')) {
    const page = await env.ASSETS.fetch(new URL('/cine',url));
    const headers = new Headers(page.headers);
    headers.delete('X-Frame-Options');
    headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors https://discord.com https://*.discord.com https://*.discordsays.com; base-uri 'none'; object-src 'none'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'");
    return new Response(page.body,{status:page.status,headers});
  }
  const op = path.slice('/api/cine'.length);
  if (!path.startsWith('/api/cine/') || !['/config','/login','/state','/media','/control','/begin','/part','/finish','/cancel','/manager'].includes(op))
    return fail('Ruta desconocida.',404);
  if (embedded && !await allowed(env.NETWORK_LIMIT,'cinema:'+network(request))) return slowDown();
  if (op === '/config') return Response.json({clientId:env.DISCORD_CLIENT_ID});
  if (op === '/login' && embedded && request.method === 'POST') {
    if (Number(request.headers.get('Content-Length'))>2048) return fail('Solicitud demasiado grande.',413);
    if (!await allowed(env.JOIN_LIMIT,'cinema:'+network(request))) return slowDown();
    return cinemaLogin(request,env);
  }
  const write = ['/begin','/part','/finish','/cancel','/control'].includes(op);
  if (request.method !== (write ? 'POST' : 'GET')) return fail('Método no permitido.',405);
  let manager = false, uid = '';
  if (embedded) {
    if (!['/state','/media'].includes(op) || !await cinemaViewer(request,env)) return fail('Abre de nuevo la actividad en Discord.',401);
  } else {
    if (write && request.headers.get('Origin') !== atelierOrigin(env)?.origin) return fail('Origen inválido.');
    const {user} = await discordIdentity(request,env,{reuseMember:!write || op === '/part'});
    if (!user) return fail('Entra con tu cuenta del Atelier.',401);
    uid = user.id;
    if ((write && op !== '/part') || op === '/manager') {
      if (!await allowed(env.CAMI_WRITE_LIMIT,'cine:'+user.id)) return slowDown();
      manager = await plushmaker(user.id,env);
      if (!manager) return fail('La cabina requiere el rol Plushmaker.');
    }
  }
  const headers = new Headers({'X-Cinema-User':uid,'X-Cinema-Manager':manager?'1':'0'});
  for (const key of ['Range','Content-Type','Content-Length']) if (request.headers.has(key)) headers.set(key,request.headers.get(key));
  if (['/control','/begin'].includes(op) && Number(headers.get('Content-Length') || Infinity)>2048) return fail('Solicitud demasiado grande.',413);
  const target = op === '/manager' ? '/state' : op;
  return env.CINEMA.getByName('atelier').fetch('https://cinema.internal'+target+url.search,
    {method:request.method,headers,body:request.body});
}
