// Cloudflare counters are local to each point of presence. Never key by submitted names.
export function network(request) {
  return 'ip:' + (request.headers.get('CF-Connecting-IP') || 'local');
}

export async function allowed(binding, key) {
  // Unit fixtures without Worker bindings run offline.
  if (!binding) return true;
  return (await binding.limit({key})).success;
}

export function slowDown(seconds = 60) {
  return Response.json({error:'Demasiadas solicitudes. Espera ' + seconds + ' segundos y vuelve a intentarlo.', retryAfter:seconds},
    {status:429, headers:{'Retry-After':String(seconds),'Cache-Control':'no-store'}});
}

export async function entrance(request, env, path) {
  if (path === '/auth/logout') return;
  let group;
  if (path === '/live') group = 'live';
  else if (path.startsWith('/auth/')) group = 'login';
  else if (path.startsWith('/api/')) {
    if (path === '/api/juegos/video' && request.method === 'GET') group = 'video';
    else group = request.method === 'GET' ? 'read' : 'write';
  }
  if (group && !await allowed(env.NETWORK_LIMIT, group + ':' + network(request))) return slowDown(10);
}

export async function roomAdmission(request, env, user, joining) {
  const key = user ? 'user:' + user.id : network(request);
  if (!joining && !await allowed(env.CREATE_LIMIT, key)) return slowDown();
  if (joining && !await allowed(env.JOIN_LIMIT, key)) return slowDown();
}

export function actionAllowed(session, type, now) {
  // The existing total frame limit still covers ICE negotiation and drawing.
  if (['signal','draw-stroke','clock','chat-send','ice-refresh'].includes(type)) return true;
  const maximum = session.id ? 24 : 4;
  if (!session.actions || now >= session.actions.until) session.actions = {count:0, until:now+2000};
  return ++session.actions.count <= maximum;
}
