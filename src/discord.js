const api = 'https://discord.com/api/v10';
const sessionCookie = '__Host-atelier-session';
const loginCookie = '__Host-atelier-login';
const sessionSeconds = 8 * 60 * 60;
const loginSeconds = 10 * 60;
const snowflake = /^\d{17,20}$/;
const configKeys = [
  'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN',
  'DISCORD_GUILD_ID', 'ATELIER_SESSION_SECRET', 'ATELIER_ORIGIN'
];

export function canEditHomepage(user) {
  return user?.id === '396368473397395477';
}

export function atelierOrigin(env) {
  try {
    const url = new URL(env.ATELIER_ORIGIN.trim());
    if (url.protocol === 'https:' && url.pathname === '/' && !url.search && !url.hash &&
        !url.username && !url.password) return url;
  } catch {}
  return null;
}

export function discordMode(env) {
  if (!configKeys.some(key => env[key])) return 'guest';
  return configKeys.every(key => env[key]) && env.ATELIER_SESSION_SECRET.length >= 32 && atelierOrigin(env)
    ? 'discord' : 'unavailable';
}

function cookie(request, name) {
  const prefix = name + '=';
  return request.headers.get('Cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(prefix))?.slice(prefix.length);
}

function setCookie(name, value, seconds) {
  return name + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}

function signingKey(env) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.ATELIER_SESSION_SECRET), {
    name: 'HMAC', hash: 'SHA-256'
  }, false, ['sign', 'verify']);
}

async function seal(data, env) {
  const payload = encode(new TextEncoder().encode(JSON.stringify(data)));
  const signed = await crypto.subtle.sign('HMAC', await signingKey(env), new TextEncoder().encode(payload));
  return payload + '.' + encode(new Uint8Array(signed));
}

async function unseal(value, env) {
  if (!value || value.length > 4096 || !/^[\w-]+\.[\w-]+$/.test(value)) return null;
  try {
    const [payload, signature] = value.split('.');
    const valid = await crypto.subtle.verify('HMAC', await signingKey(env), decode(signature), new TextEncoder().encode(payload));
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(decode(payload)));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function returnPath(raw, origin) {
  if (!raw || !raw.startsWith('/') || raw.length > 2048) return '/perfil';
  try {
    const target = new URL(raw, origin);
    if (target.origin === origin && ['/', '/juegos', '/perfil', '/cuenta', '/ajustes', '/roles', '/rankings', '/boosters', '/tienda', '/saldo', '/niveles'].includes(target.pathname)) {
      return target.pathname + target.search;
    }
  } catch {}
  return '/perfil';
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}

function json(value, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function memberOf(id, env) {
  return fetch(api + '/guilds/' + env.DISCORD_GUILD_ID + '/members/' + id, {
    headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN }
  });
}

function identity(user, member) {
  const hash = member.avatar || user.avatar;
  const path = member.avatar ? 'guilds/' + member.guildId + '/users/' + user.id + '/avatars/' : 'avatars/' + user.id + '/';
  return {
    id: user.id,
    name: member.nick || user.global_name || user.username,
    avatar: hash ? 'https://cdn.discordapp.com/' + path + hash + '.webp?size=128' : null
  };
}

export async function discordIdentity(request, env) {
  const mode = discordMode(env);
  if (mode !== 'discord') return { mode };
  const session = await unseal(cookie(request, sessionCookie), env);
  if (session?.kind !== 'session' || !snowflake.test(session.userId)) return { mode };

  const response = await memberOf(session.userId, env);
  if (response.status === 404) return { mode, problem: 'membership' };
  if (!response.ok) return { mode, problem: 'discord' };
  const member = await response.json();
  if (!member.user || member.user.id !== session.userId || member.pending) return { mode, problem: 'membership' };
  member.guildId = env.DISCORD_GUILD_ID;
  return { mode, user: identity(member.user, member), member };
}

export async function discordRoute(request, env, url) {
  const mode = discordMode(env);
  const callback = '/auth/discord/callback';
  if (url.pathname === '/api/session') {
    if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
    const { user, member, problem } = await discordIdentity(request, env);
    if (!user) return json({ mode, user: null, problem });
    if (url.searchParams.get('roles') !== '1') return json({ mode, user, canEditHomepage: canEditHomepage(user) });
    const catalogue = await fetch(api + '/guilds/' + env.DISCORD_GUILD_ID + '/roles', {
      headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN }
    });
    if (!catalogue.ok) return json({ mode, user, rolesUnavailable: true });
    const assigned = new Set(member.roles);
    const roles = (await catalogue.json()).filter(role => assigned.has(role.id))
      .sort((a, b) => b.position - a.position).map(({ id, name, permissions }) => ({
        id, name, administrator: (BigInt(permissions ?? 0) & 8n) !== 0n
      }));
    const boosterId = env.DISCORD_BOOSTER_ROLE_ID;
    return json({ mode, user, roles, booster: boosterId ? assigned.has(boosterId) : null });
  }
  if (url.pathname === '/auth/logout') {
    const canonical = atelierOrigin(env);
    const expectedOrigin = canonical?.host === url.host ? canonical.origin : url.origin;
    if (request.method !== 'POST' || request.headers.get('Origin') !== expectedOrigin) {
      return json({ error: 'Solicitud inválida' }, 403);
    }
    return redirect('/', [setCookie(sessionCookie, '', 0)]);
  }
  if (!['/auth/discord', callback].includes(url.pathname)) return json({ error: 'Ruta no encontrada' }, 404);
  if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
  if (mode !== 'discord') return redirect('/perfil?login=config');
  if (env.DISCORD_CLIENT_SECRET.trim() === env.DISCORD_CLIENT_ID.trim()) {
    return redirect('/perfil?login=secreto');
  }
  const canonical = atelierOrigin(env);
  // Only switch hostnames here. The public HTTPS origin is used for OAuth and
  // the request scheme seen by the Worker may reflect its reverse proxy.
  if (url.host !== canonical.host) {
    return redirect(new URL(url.pathname + url.search, canonical).href);
  }

  const redirectUri = canonical.origin + callback;
  if (url.pathname === '/auth/discord') {
    const state = encode(crypto.getRandomValues(new Uint8Array(32)));
    const login = await seal({
      kind: 'login', state, returnTo: returnPath(url.searchParams.get('volver'), canonical.origin),
      exp: Date.now() + loginSeconds * 1000
    }, env);
    const authorization = new URL('https://discord.com/oauth2/authorize');
    authorization.search = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify', redirect_uri: redirectUri, state
    });
    return redirect(authorization.href, [setCookie(loginCookie, login, loginSeconds)]);
  }

  const login = await unseal(cookie(request, loginCookie), env);
  const clear = setCookie(loginCookie, '', 0);
  const code = url.searchParams.get('code');
  if (login?.kind !== 'login' || login.state !== url.searchParams.get('state') || !code) {
    return redirect('/perfil?login=cancelado', [clear]);
  }
  const tokenResponse = await fetch(api + '/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code', code, redirect_uri: redirectUri
    })
  });
  if (!tokenResponse.ok) return redirect('/perfil?login=discord', [clear]);
  const { access_token } = await tokenResponse.json();
  if (!access_token) return redirect('/perfil?login=discord', [clear]);
  const userResponse = await fetch(api + '/users/@me', { headers: { Authorization: 'Bearer ' + access_token } });
  if (!userResponse.ok) return redirect('/perfil?login=discord', [clear]);
  const user = await userResponse.json();
  if (!snowflake.test(user.id)) return redirect('/perfil?login=discord', [clear]);
  const memberResponse = await memberOf(user.id, env);
  if (memberResponse.status === 404) return redirect('/perfil?login=miembro', [clear]);
  if (!memberResponse.ok) return redirect('/perfil?login=discord', [clear]);
  const member = await memberResponse.json();
  if (member.pending || member.user?.id !== user.id) return redirect('/perfil?login=miembro', [clear]);
  const session = await seal({ kind: 'session', userId: user.id, exp: Date.now() + sessionSeconds * 1000 }, env);
  return redirect(login.returnTo, [clear, setCookie(sessionCookie, session, sessionSeconds)]);
}
