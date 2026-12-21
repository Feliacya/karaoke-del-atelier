const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const TTL = 21600;
export function turnConfigured(env) {
  return Boolean((env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) || (env.TURN_URL && env.TURN_USERNAME && env.TURN_CREDENTIAL));
}
export function staticIceServers(env) {
  const servers = STUN.map(server => ({ urls: [...server.urls] }));
  if (env.TURN_URL && env.TURN_USERNAME && env.TURN_CREDENTIAL) servers.push({
    urls: env.TURN_URL.split(',').map(url => url.trim()).filter(Boolean), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  return servers;
}
export class TurnCredentials {
  // Workers requires the native fetch receiver to be globalThis, never this service.
  constructor(env, fetcher = (url, options) => globalThis.fetch(url, options)) { this.env = env; this.fetcher = fetcher; this.cache = new Map(); this.pending = new Map(); }
  async get(subject, now = Date.now()) {
    const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: secret } = this.env;
    if (!id || !secret) return { iceServers: staticIceServers(this.env), expiresAt: null };
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(id)) throw new Error('TURN key configuration is invalid');
    const cached = this.cache.get(subject);
    if (cached && cached.refreshAt > now) return cached.result;
    if (this.pending.has(subject)) return this.pending.get(subject);
    const request = this.generate(id, secret, now).then(result => {
      for (const [key, value] of this.cache) if (value.refreshAt <= now) this.cache.delete(key);
      this.cache.set(subject, { refreshAt: now + 30 * 60000, result });
      return result;
    }).finally(() => this.pending.delete(subject));
    this.pending.set(subject, request);
    return request;
  }
  async generate(id, secret, now) {
    const response = await this.fetcher(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }), signal: AbortSignal.timeout(8000), redirect: 'manual'
    });
    if (!response.ok) throw new Error('TURN credential service unavailable');
    const data = await response.json();
    const servers = Array.isArray(data.iceServers) ? data.iceServers : [];
    if (!servers.some(server => [server.urls].flat().some(url => typeof url === 'string' && /^turns?:/.test(url)) &&
      typeof server.username === 'string' && server.username && typeof server.credential === 'string' && server.credential)) {
      throw new Error('TURN credential service returned no relay');
    }
    return { iceServers: servers, expiresAt: now + TTL * 1000 };
  }
}
