// Only the trusted Cami service decides who has the Plushmaker role.
export async function bingoPermission(userId, env) {
  if (!/^[0-9]{17,20}$/.test(userId ?? '') || !env.ATELIER_WEB_TOKEN) return false;
  try {
    const origin = new URL(env.CAMI_API_ORIGIN?.trim());
    if (origin.protocol !== 'https:' || origin.username || origin.password) return false;
    const response = await fetch(new URL('/juegos/bingo/permisos', origin), {
      headers: {Authorization:'Bearer '+env.ATELIER_WEB_TOKEN, 'X-Atelier-User':userId},
      redirect:'manual', signal:AbortSignal.timeout(5000)
    });
    return response.ok && (await response.json()).canCreate === true;
  } catch { return false; }
}
