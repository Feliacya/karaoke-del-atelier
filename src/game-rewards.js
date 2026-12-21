const rewardTimeoutMs = 10000;
const retentionMs = 7 * 24 * 60 * 60 * 1000;
const prefix = 'reward-job:';
const transportVersion = 2;

function rewardMatch(room) {
  if (room.bingo) return room.bingo.result && {
    game: 'bingo', code: room.bingo.matchCode, result: room.bingo.result,
    separateJob: true, winner: room.bingo.winner?.id,
    eligible: room.bingo.prize > 0 || Boolean(room.bingo.prizeItem), itemId: room.bingo.prizeItem?.id, prize: room.bingo.prize, organizer: room.bingoOrganizer
  };
  if (room.thinkie) return room.thinkie.result && {
    game: 'thinkie', code: room.thinkie.matchCode, result: room.thinkie.result,
    winner: room.thinkie.winner, eligible: true
  };
  if (room.stitch) return room.stitch.result && {
    game: 'stitch', code: room.stitch.matchCode ?? room.code, result: room.stitch.result,
    separateJob: Boolean(room.stitch.matchCode),
    winner: room.stitch.winner, eligible: room.stitch.playedOut
  };
  const result = (room.contest?.scores ?? room.top?.scoring ?? room.drawing?.telephone?.scoring)?.result;
  return result && { game: room.contest ? 'karaoke' : room.top ? 'tops' : 'draw', code: room.code, result, eligible: true };
}

const keyFor = match => (match.game === 'thinkie' || match.separateJob) ? prefix + match.code : 'reward';

export function prepareGameReward(room, storage, now) {
  const match = rewardMatch(room);
  if (!match?.code) return;
  const key = keyFor(match);
  const existing = storage.get(key);
  // Older terminal failures dropped the request. Recover it from the saved final standings.
  if (existing?.next && existing.transport !== transportVersion) {
    storage.put(key, { ...existing, transport: transportVersion, next: now });
    return;
  }
  if (existing && (!existing.failed || existing.players)) return;
  const players = match.result.filter(player => /^[0-9]{17,20}$/.test(player.discordId ?? '')).map(player => ({
    id: player.discordId, score: match.winner ? Number(player.id === match.winner) : player.score
  }));
  if (!match.eligible || new Set(players.map(p=>p.id)).size !== players.length || players.length < 2 || (match.winner && !players.some(player => player.score === 1))) {
    storage.put(key, { skipped: true });
    return;
  }
  storage.put(key, { game: match.game, code: match.code, players, ...(match.game === 'bingo' ? {prize: match.prize, ...(match.itemId ? {itemId: match.itemId} : {}), organizer: match.organizer} : {}), queued: now, next: now, attempts: 0, transport: transportVersion });
}

export function gameRewardState(room, storage) {
  const match = rewardMatch(room);
  if (!match?.code) return;
  const reward = storage.get(keyFor(match));
  if (!reward) return;
  if (reward.payouts) return {
    code: match.code,
    payouts: Object.fromEntries(match.result.map(player => [player.id, reward.payouts[player.discordId] ?? 0]))
  };
  return { status: reward.skipped ? 'skipped' : reward.failed ? 'failed' : reward.attempts ? 'retrying' : 'pending' };
}

function jobs(storage) {
  const previous = storage.get('reward');
  const current = new Map(storage.list({ prefix }));
  if (previous) current.set('reward', previous);
  return current;
}

export function rewardDeadlines(storage) {
  return [...jobs(storage).values()].map(job => job.next).filter(Boolean);
}

function retryDelay(response) {
  const retry = response.headers.get('Retry-After');
  if (!retry) return 0;
  return /^\d+$/.test(retry) ? Number(retry) * 1000 : Math.max(0, Date.parse(retry) - Date.now()) || 0;
}

async function rewardRequest(job, env) {
  let origin;
  try { origin = new URL(env.CAMI_API_ORIGIN?.trim()); } catch {}
  if (origin?.protocol !== 'https:' || origin.username || origin.password || !env.ATELIER_WEB_TOKEN) {
    throw new Error('Conexión con Cami sin configurar');
  }
  return fetch(new URL(job.game === 'bingo' ? '/juegos/bingo/recompensas' : '/juegos/recompensas', origin), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.ATELIER_WEB_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ game: job.game, code: job.code, players: job.players, ...(job.game === 'bingo' ? {prize: job.prize, ...(job.itemId ? {itemId: job.itemId} : {}), organizer: job.organizer} : {}) }),
    redirect: 'manual', signal: AbortSignal.timeout(rewardTimeoutMs)
  });
}

export async function rewardHealth(env) {
  try {
    // The bot rejects an empty roster before opening a balance transaction.
    const response = await rewardRequest({ game: 'thinkie', code: 'HealthCheck0', players: [] }, env);
    const body = response.status === 400 ? await response.json().catch(() => null) : null;
    const valid = typeof body?.error === 'string';
    const bingoResponse = valid ? await rewardRequest({game:'bingo',code:'HealthCheck0',players:[],prize:1,organizer:'00000000000000000'},env) : null;
    const bingoBody = bingoResponse?.status === 400 ? await bingoResponse.json().catch(()=>null) : null;
    return { reachable: valid, bingoReady: typeof bingoBody?.error === 'string', ...(valid ? {} : { status: response.status }) };
  } catch {
    return { reachable: false };
  }
}

// Only accept a receipt bound to this game, roster and result.
export function validateReceipt(job, receipt) {
  const {payouts, scores, itemId, organizer, prize, event} = receipt ?? {};
  const roster = job.players;
  const exactRoster = values => values && typeof values === 'object' && !Array.isArray(values) &&
    Object.keys(values).length === roster.length && roster.every(p=>Object.hasOwn(values,p.id));
  if (event !== 'web-game-'+job.game+'-'+job.code || !exactRoster(scores) || !exactRoster(payouts) ||
      new Set(roster.map(p=>p.id)).size !== roster.length || roster.some(p=>scores[p.id]!==p.score))
    throw new Error('Recibo de partida inválido');
  if (itemId !== job.itemId || (job.game === 'bingo' && (organizer !== job.organizer || prize !== job.prize)))
    throw new Error('Premio inesperado');
  const best = Math.max(...roster.map(p=>p.score));
  for (const {id,score} of roster) {
    const amount = payouts[id];
    let min = 200, max = 200;
    switch (job.game) {
      case 'bingo': min = max = score ? job.prize : 0; break;
      case 'thinkie': min = max = score ? 500 : 200; break;
      case 'stitch': min = max = score ? 500 * (roster.length-1) : 200; break;
      case 'tops': min += 100*score; max += 200*score; break;
      case 'karaoke':
      case 'draw':
        if (score && score === best) { min += 600; max += 1000; }
        break;
      default: throw new Error('Juego desconocido');
    }
    if (!Number.isSafeInteger(amount) || amount < min || amount > max) throw new Error('Importe de premio inválido');
  }
}

async function sendReward(job, env) {
  const response = await rewardRequest(job, env);
  if (!response.ok) {
    throw Object.assign(new Error('Cami respondió HTTP ' + response.status), {
      retryAfter: retryDelay(response),
      permanent: [400, 409, 422].includes(response.status)
    });
  }
  const receipt = await response.json();
  validateReceipt(job, receipt);
  const {payouts} = receipt;
  return payouts;
}

export async function settleGameRewards(ctx, env) {
  const storage = ctx.storage.kv;
  for (const [key] of jobs(storage)) {
    const job = storage.get(key);
    const now = Date.now();
    if (!job?.next || job.next > now) continue;
    job.queued ??= now;
    job.transport = transportVersion;
    job.next = now + rewardTimeoutMs + 2000;
    storage.put(key, job);
    // Persist a wake-up before the request, without replacing an earlier game alarm.
    const alarm = await ctx.storage.getAlarm();
    if (alarm === null || alarm <= now || alarm > job.next) await ctx.storage.setAlarm(job.next);
    try {
      const payouts = await sendReward(job, env);
      storage.put(key, { payouts });
    } catch (error) {
      job.attempts++;
      if (error.permanent || now - job.queued >= retentionMs) {
        delete job.next;
        job.failed = true;
      } else {
        job.next = Date.now() + Math.max(error.retryAfter ?? 0, Math.min(3600000, 5000 * 2 ** Math.min(10, job.attempts)));
      }
      storage.put(key, job);
      console.error('Abono de partida', job.game, job.code, job.attempts, error.message);
    }
  }
}
