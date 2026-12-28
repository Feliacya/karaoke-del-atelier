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
    if (target.origin === origin && ['/', '/juegos', '/perfil', '/cuenta', '/ajustes', '/roles', '/rankings', '/boosters', '/tienda', '/saldo', '/niveles', '/cine'].includes(target.pathname)) {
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

function json(value, status = 200, retryAfter) {
  const headers = { 'Cache-Control': 'no-store' };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  return Response.json(value, { status, headers });
}

async function memberOf(id, env) {
  return fetch(api + '/guilds/' + env.DISCORD_GUILD_ID + '/members/' + id, {
    headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN },
    signal: AbortSignal.timeout(5000)
  });
}

function identity(user, member) {
  const hash = member.avatar || user.avatar;
  const path = member.avatar ? 'guilds/' + member.guildId + '/users/' + user.id + '/avatars/' : 'avatars/' + user.id + '/';
  const defaultAvatar = user.discriminator && user.discriminator !== '0' ?
    Number(user.discriminator) % 5 : Number((BigInt(user.id) >> 22n) % 6n);
  return {
    id: user.id,
    username: user.username,
    name: member.nick || user.global_name || user.username,
    avatar: hash ? 'https://cdn.discordapp.com/' + path + hash + '.webp?size=128' : 'https://cdn.discordapp.com/embed/avatars/' + defaultAvatar + '.png'
  };
}

const recentMembers = new Map();

// Only the allowlisted internal game request receives this grant.
const activitySessions = new WeakMap();
export async function activityGrant(request, internal, env) {
  if (discordMode(env) !== 'discord') return false;
  const grant = await unseal(cookie(request, 'atelier-cine'), env);
  if (grant?.kind !== 'cinema' || !snowflake.test(grant.id) || !grant.sid || !(grant.exp > Date.now())) return false;
  activitySessions.set(internal, {channel:grant.channel, id:grant.sid, userId:grant.id, exp:grant.exp});
  return true;
}
export async function bindActivity(request, internal, env) {
  const session=activitySessions.get(internal);
  const {instanceId}=(await internal.json().catch(()=>null)) || {};
  if (typeof instanceId!=='string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(instanceId)) return json({},400);
  const read=async path=>{
    const res=await fetch(api+path,{headers:{Authorization:'Bot '+env.DISCORD_BOT_TOKEN},signal:AbortSignal.timeout(4500)});
    return res.ok ? res.json() : null;
  };
  const instance=await read('/applications/'+env.DISCORD_CLIENT_ID+'/activity-instances/'+instanceId);
  const id=instance?.location?.channel_id;
  if (!snowflake.test(id) || instance.location.guild_id!==env.DISCORD_GUILD_ID ||
      !instance.users?.includes(session.userId)) return json({},403);
  const info=await read('/channels/'+id).catch(()=>null);
  const channel={id,name:info?.name || id};
  const token=await seal({kind:'cinema',id:session.userId,sid:session.id,exp:session.exp,channel},env);
  const response=json({channel});
  response.headers.set('Set-Cookie','atelier-cine='+token+'; Domain='+env.DISCORD_CLIENT_ID+
    '.discordsays.com; Path=/; Secure; HttpOnly; SameSite=None; Partitioned; Max-Age='+Math.floor((session.exp-Date.now())/1000));
  return response;
}
async function loginGrant(request, env) {
  if (activitySessions.has(request)) return activitySessions.get(request);
  const session = await unseal(cookie(request, sessionCookie), env);
  if (session?.kind !== 'session' || !snowflake.test(session.userId) ||
      !Number.isSafeInteger(session.exp)) return null;
  // Cookies issued before this migration have no sid and expire within eight hours.
  const id = session.sid ?? ('legacy-' + session.userId + '-' + session.exp);
  return { id, exp:session.exp, userId:session.userId };
}

export async function sessionActive(env, grant) {
  if (!grant?.id || !(grant.exp > Date.now())) return false;
  const active = await env.SESSION_REVOCATIONS.getByName(grant.id).active();
  return active === true && grant.exp > Date.now();
}

export async function discordIdentity(request, env, { reuseMember = false } = {}) {
  const mode = discordMode(env);
  if (mode !== 'discord') return { mode };
  const session = await loginGrant(request, env);
  try {
    if (!await sessionActive(env, session)) return { mode };
  } catch {
    return { mode, problem:'discord' };
  }
  const key = env.DISCORD_GUILD_ID + ':' + session.userId;
  const recent = recentMembers.get(key);
  if (reuseMember && recent?.expires > Date.now()) {
    return { mode, grant:session, user: identity(recent.member.user, recent.member), member: recent.member };
  }

  try {
    const response = await memberOf(session.userId, env);
    if (response.status === 404) {
      recentMembers.delete(key);
      return { mode, problem: 'membership' };
    }
    if (!response.ok) return { mode, problem: 'discord', retryAfter: response.headers.get('Retry-After') };
    const member = await response.json();
    if (member.user?.id !== session.userId) return { mode, problem: 'discord' };
    if (member.pending || member.user.bot) {
      recentMembers.delete(key);
      return { mode, problem: 'membership' };
    }
    member.guildId = env.DISCORD_GUILD_ID;
    if (recentMembers.size >= 256) recentMembers.delete(recentMembers.keys().next().value);
    recentMembers.set(key, { member, expires: Date.now() + 12_000 });
    return { mode, grant:session, user: identity(member.user, member), member };
  } catch {
    return { mode, problem: 'discord' };
  }
}

export async function discordRoute(request, env, url) {
  const mode = discordMode(env);
  const callback = '/auth/discord/callback';
  if (url.pathname === '/api/session') {
    if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
    const { user, member, problem, retryAfter } = await discordIdentity(request, env, { reuseMember: true });
    if (problem === 'discord') {
      return json({ mode, user: null, problem, error: 'Discord no pudo comprobar tu sesión en este momento.' }, 503, retryAfter);
    }
    if (!user) return json({ mode, user: null, problem });
    if (url.searchParams.get('roles') !== '1') return json({ mode, user, canEditHomepage: canEditHomepage(user) });
    const catalogue = await fetch(api + '/guilds/' + env.DISCORD_GUILD_ID + '/roles', {
      headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN }, signal: AbortSignal.timeout(5000)
    }).catch(() => null);
    if (!catalogue?.ok) return json({ mode, user, rolesUnavailable: true });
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
    const grant = await loginGrant(request, env);
    if (grant) {
      try {
        await env.SESSION_REVOCATIONS.getByName(grant.id).revoke(grant.exp);
      } catch {
        return json({error:'No se pudo cerrar la sesión. Inténtalo de nuevo.'}, 503);
      }
    }
    return redirect('/', [setCookie(sessionCookie, '', 0), setCookie(loginCookie, '', 0)]);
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
  const memberResponse = await memberOf(user.id, env).catch(() => null);
  if (!memberResponse) return redirect('/perfil?login=discord', [clear]);
  if (memberResponse.status === 404) return redirect('/perfil?login=miembro', [clear]);
  if (!memberResponse.ok) return redirect('/perfil?login=discord', [clear]);
  const member = await memberResponse.json();
  if (member.pending || member.user?.id !== user.id) return redirect('/perfil?login=miembro', [clear]);
  const session = await seal({ kind: 'session', sid: crypto.randomUUID(), userId: user.id, exp: Date.now() + sessionSeconds * 1000 }, env);
  return redirect(login.returnTo, [clear, setCookie(sessionCookie, session, sessionSeconds)]);
}

// A spectator grant is deliberately separate from a portal login. It cannot manage the show.
export async function cinemaLogin(request, env) {
  let stage = 'solicitud';
  const fail = () => json({error:'No se pudo validar el acceso al Atelier.',stage}, 403);
  if (discordMode(env) !== 'discord' || request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail();
  try {
    const {code} = await request.json();
    if (typeof code !== 'string' || !code || code.length > 512) return fail();
    stage = 'E01 · No se pudo contactar con Discord';
    const token = await fetch('https://discord.com/api/oauth2/token', {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.DISCORD_CLIENT_ID.trim(), client_secret:env.DISCORD_CLIENT_SECRET.trim(),
        grant_type:'authorization_code', code}).toString()
    });
    // Never return Discord's response body or error_description to the browser.
    const result = await token.json().catch(()=>null);
    if (!token.ok) {
      if (token.status>=300 && token.status<400) stage='E08 · Redirección de Discord rechazada';
      else if (token.status===429) stage='E02 · Discord pide esperar antes de reintentar';
      else if (result?.error==='invalid_client') stage='E03 · Discord rechazó las credenciales de Cami';
      else if (result?.error==='invalid_grant') stage='E04 · Discord rechazó el código de autorización';
      else if (result?.error==='invalid_request') stage='E05 · Discord rechazó la solicitud de autorización';
      else stage='E06 · Discord respondió HTTP '+token.status;
      return fail();
    }
    if (!result) { stage='E07 · Respuesta de Discord ilegible'; return fail(); }
    const {access_token, scope} = result;
    stage = 'permisos';
    if (!access_token || typeof scope !== 'string' || !scope.split(/\s+/).includes('identify')) return fail();
    stage = 'identidad';
    const me = await fetch(api + '/users/@me', {headers:{Authorization:'Bearer '+access_token}, signal:AbortSignal.timeout(5000)});
    if (!me.ok) return fail();
    const {id} = await me.json();
    if (!snowflake.test(id)) return fail();
    stage = 'membresía';
    const member = await memberOf(id,env);
    if (!member.ok || (await member.json()).pending) return fail();
    stage = 'sesión';
    const exp = Date.now() + 4 * 3600000;
    const grant = await seal({kind:'cinema', id, exp, sid:crypto.randomUUID()}, env);
    const response = json({access_token}, 200);
    response.headers.set('Set-Cookie', 'atelier-cine='+grant+'; Domain='+env.DISCORD_CLIENT_ID+
      '.discordsays.com; Path=/; Secure; HttpOnly; SameSite=None; Partitioned; Max-Age=14400');
    return response;
  } catch { return fail(); }
}

export async function cinemaViewer(request, env) {
  if (discordMode(env) !== 'discord') return null;
  const grant = await unseal(cookie(request, 'atelier-cine'), env);
  if (grant?.kind === 'cinema' && snowflake.test(grant.id)) return grant.id;
  return null;
}

