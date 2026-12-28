import { activityGrant, bindActivity } from './discord.js';

const endpoints = new Map([
  ['/api/activity/bind',['POST']], ['/api/activity/presence',['POST']],
  ['/api/session',['GET']], ['/api/cami/saldo',['GET']], ['/api/cami/poker',['GET','POST']], ['/api/juegos/salas',['GET','DELETE']],
  ['/api/juegos/bingo/permisos',['GET']], ['/api/juegos/estado-premios',['GET']],
  ['/api/juegos/imagen',['GET','POST']], ['/api/juegos/video',['GET','POST']], ['/live',['GET']]
]);
const pages = new Map([['','/activities'],['/','/activities'],['/cine','/cine'],
  ['/juegos','/juegos'],['/thinkie-escenario','/thinkie-escenario']]);
const assets = /^\/(?:atelier\/[\w./%-]+|cine-static\/(?:hub|player)\.(?:js|css)|(?:portal|thinkie-escenario)\.(?:css|js)|style\.css|(?:app|chat|tops|drawing|scoring|stitch|bingo|karaoke-clock|thinkie-sala)\.js)$/;

export async function activityRoute(request,env,url,dispatch) {
  const path=url.pathname.slice('/cine-activity'.length);
  if (pages.has(path) && request.method==='GET') {
    const page=await env.ASSETS.fetch(new URL(pages.get(path),url));
    const headers=new Headers(page.headers);
    headers.delete('X-Frame-Options');
    headers.set('Content-Security-Policy', [
      "default-src 'self'", "frame-ancestors 'self' https://discord.com https://*.discord.com https://*.discordsays.com",
      "base-uri 'none'", "object-src 'none'", "media-src 'self' blob: data:",
      "style-src 'self' 'unsafe-inline'", "img-src 'self' https: blob: data:",
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
      "script-src 'self' https://www.youtube.com https://s.ytimg.com",
      "connect-src 'self' wss://"+env.DISCORD_CLIENT_ID+".discordsays.com"
    ].join('; '));
    const response=new Response(page.body,{status:page.status,headers});
    if (!page.ok || pages.get(path)==='/activities') return response;
    // Only embedded game documents share the Activity backdrop.
    return new HTMLRewriter().on('head',{
      element(head) {
        head.append('<style>#private-room-tools,#thinkie-share,#thinkie-share-link{display:none!important}</style>',{html:true});
        if(path==='/thinkie-escenario' || ['thinkie','stitch'].includes(url.searchParams.get('modo'))) return;
        head.append('<link rel="stylesheet" href="/atelier/activity-room.css">',{html:true});
      }
    }).transform(response);
  }
  if (request.method==='GET' && assets.test(path)) return env.ASSETS.fetch(new URL(path,url));
  if (!endpoints.get(path)?.includes(request.method)) return new Response(null,{status:404});
  const origin=request.headers.get('Origin');
  if ((origin || request.method!=='GET' || path==='/live') && origin!=='https://'+env.DISCORD_CLIENT_ID+'.discordsays.com')
    return new Response(null,{status:403});
  url.pathname=path;
  const internal=new Request(url,request);
  if (!await activityGrant(request,internal,env)) return Response.json({error:'Vuelve a abrir la actividad.'},{status:401});
  if (path==='/api/activity/bind') return bindActivity(request,internal,env);
  // Membership was just verified at login. Avoid a second member lookup and
  // a guild-wide roles request just to verify the partitioned cookie.
  if (path==='/api/session' && url.searchParams.get('check')==='1')
    return Response.json({active:true});
  internal.headers.delete('Cookie');
  internal.headers.set('Origin',url.origin);
  return dispatch(internal);
}




