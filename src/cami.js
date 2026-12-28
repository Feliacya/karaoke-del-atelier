import { allowed, network, slowDown } from './traffic.js';
import { atelierOrigin, discordIdentity } from './discord.js';

const publicPath = /^\/perfiles\/[0-9]{17,20}(?:\/imagen)?$/;
const readPath = /^\/(poker|cuenta(?:\/decoracion)?|saldo(?:\/historial)?|rankings|miembros|notificaciones|tienda|boosters|niveles(?:\/exportar)?|roles(?:\/editar)?|plushmaker\/(?:gifs(?:\/imagen)?|mensajes))$/;
const writePath = /^\/(cuenta(?:\/decoracion)?|niveles|notificaciones|roles\/editar|boosters\/(?:color|titulo|icono))$/;

function failure(error, status, { retryAfter, retryable } = {}) {
  const headers = { 'Cache-Control': 'no-store' };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  return Response.json({ error, retryable }, { status, headers });
}

export async function camiRoute(request, env, url) {
  const path = url.pathname.slice('/api/cami'.length);
  const publicRead = request.method === 'GET' && publicPath.test(path);
  const edit = (request.method === 'PUT' && writePath.test(path)) ||
    (request.method === 'POST' && ['/poker', '/tienda/compras', '/tienda/regalos', '/saldo/regalos', '/niveles/importar', '/plushmaker/gifs', '/plushmaker/webhook', '/plushmaker/mensajes'].includes(path));
  if (!publicRead && !edit && !(request.method === 'GET' && readPath.test(path))) {
    return failure('Ruta no disponible.', 404);
  }

  let user,channel;
  if (!publicRead || (publicRead && !path.endsWith('/imagen') && request.headers.has('Cookie'))) {
    const account = await discordIdentity(request, env, { reuseMember: !edit && !path.startsWith('/niveles') && path !== '/roles/editar' });
    if (account.problem === 'discord') {
      return failure('Discord no pudo comprobar tu sesión en este momento.', 503, { retryAfter: account.retryAfter });
    }
    user = account.user;
    channel=account.grant?.channel?.id;
    if (!user && !publicRead) return failure('Entra con Discord para continuar.', 401);
  }
  if (edit) {
    const canonical = atelierOrigin(env);
    if (request.headers.get('Origin') !== (canonical?.origin ?? url.origin)) return failure('Origen inválido.', 403);
  }

  const key = user ? 'user:' + user.id : network(request);
  if (!await allowed(edit ? env.CAMI_WRITE_LIMIT : env.CAMI_READ_LIMIT, key)) return slowDown();

  const origin = env.CAMI_API_ORIGIN?.trim();
  if (!origin || !env.ATELIER_WEB_TOKEN) return failure('La conexión con Cami aún no está activada.', 503, { retryable: false });
  try {
    const base = new URL(origin);
    if (base.protocol !== 'https:' || base.username || base.password) return failure('La conexión con Cami aún no está activada.', 503, { retryable: false });
    const target = new URL(path + url.search, base);
    const headers = new Headers({ Authorization: 'Bearer ' + env.ATELIER_WEB_TOKEN });
    if (channel && path==='/poker') headers.set('X-Atelier-Channel',channel);
    if (user) headers.set('X-Atelier-User', user.id);
    if (edit && request.headers.has('Content-Type')) headers.set('Content-Type', request.headers.get('Content-Type'));
    const response = await fetch(target, {
      method: request.method, headers, body: edit ? request.body : null,
      redirect: 'manual', signal: AbortSignal.timeout(12000)
    });
    if (response.status >= 300 && response.status < 400) {
      // Never forward the shared token to a redirect destination.
      return failure('La URL configurada de Cami redirige a otra dirección.', 502, { retryable: false });
    }
    if (response.status === 401) {
      return failure('Cami rechazó la conexión. El secreto compartido debe coincidir en Railway y Cloudflare.', 502, { retryable: false });
    }
    if (!response.headers.get('Content-Type')?.startsWith('application/json') && !path.endsWith('/imagen')) {
      if (!response.ok) return failure(response.status === 403 ? 'Esta categoría requiere acceso al canal correspondiente en Discord.' :
        response.status === 404 ? 'No encontramos el perfil.' : 'Cami no pudo responder.', response.status, { retryAfter: response.headers.get('Retry-After') });
      return failure('Cami devolvió una respuesta inesperada.', 502);
    }
    const resultHeaders = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const type = response.headers.get('Content-Type') || '';
    if (path.endsWith('/imagen') && (!response.ok || !/^image\/(?:gif|png|jpeg|webp)(?:;|$)/.test(type))) {
      return failure('Imagen no disponible.', 404);
    }
    if (type) resultHeaders.set('Content-Type', type);
    const retryAfter = response.headers.get('Retry-After');
    if (retryAfter) resultHeaders.set('Retry-After', retryAfter);
    if (path === '/niveles/exportar' && response.ok) {
      const disposition = response.headers.get('Content-Disposition');
      if (disposition) resultHeaders.set('Content-Disposition', disposition);
    }
    return new Response(response.body, { status: response.status, headers: resultHeaders });
  } catch {
    return failure('Cami no está disponible en este momento.', 502);
  }
}


