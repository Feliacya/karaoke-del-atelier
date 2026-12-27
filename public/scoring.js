'use strict';

let rewardBalanceLoaded = false;
function showGameResult(target, result, unit, { compact = false, heading: title, playerTotal, skippedMessage } = {}) {
  const mount = $(target);
  mount.hidden = !result;
  if (!result) return;
  const heading = document.createElement('h3');
  const rows = document.createElement('ol');
  rows.className = compact ? 'podium-others' : 'game-podium';
  const other = document.createElement('ol');
  other.className = 'podium-others';
  const best = result[0]?.score;
  const winners = best > 0 ? result.filter(player => player.score === best) : [];
  heading.textContent = title ?? (winners.length > 1 ? 'Empate en el primer puesto' :
    winners.length === 1 ? '¡Ganó ' + winners[0].name + '!' : 'Resultados de la partida');
  const reward = state?.rewards;
  if (reward?.payouts?.[self] && !rewardBalanceLoaded) {
    rewardBalanceLoaded = true;
    api('/api/cami/saldo').then(data => updateHeaderBalance(data.balance)).catch(() => {});
  }
  let rank = 1;
  for (const [index, player] of result.entries()) {
    if (index && player.score !== result[index - 1].score) rank = index + 1;
    const row = document.createElement('li');
    const position = document.createElement('span');
    position.className = 'podium-place';
    position.textContent = best > 0 ? rank + '.º' : '—';
    const name = document.createElement('strong');
    name.textContent = player.name;
    const totals = document.createElement('span');
    totals.className = 'podium-score';
    totals.textContent = playerTotal?.(player) ?? (player.score + ' ' + (player.score === 1 ? (unit === 'likes' ? 'like' : 'punto') : unit));
    if (compact) {
      row.append(name, totals);
      rows.append(row);
    } else if (index < 3) {
      const avatar = document.createElement('span');
      avatar.className = 'avatar';
      avatar.setAttribute('aria-hidden', 'true');
      const url = player.avatar ?? state.members.find(member => member.id === player.id)?.avatar;
      if (url) {
        const image = document.createElement('img');
        image.alt = '';
        image.src = url;
        avatar.append(image);
      } else avatar.textContent = player.name[0]?.toUpperCase() ?? '?';
      row.dataset.slot = index + 1;
      row.append(position, avatar, name, totals);
      rows.append(row);
    } else {
      row.append(position, name, totals);
      other.append(row);
    }
    const paid = reward?.payouts?.[player.id];
    if (Number.isSafeInteger(paid)) {
      const receipt = document.createElement('div');
      receipt.className = 'button-receipt';
      const line = (reason, value) => {
        const item = document.createElement('div');
        item.textContent = reason + ' +' + value.toLocaleString('es-ES');
        receipt.append(item);
      };
      // Only split confirmed amounts validated by game-rewards.js.
      // Unicarta replaces the participation award with a winner payout.
      if (target === 'stitch-results' && paid > 200) line('Victoria', paid);
      else if (paid >= 200) {
        line('Participación', 200);
        if (paid > 200) line(target === 'tops-results' ? 'Me gusta' : 'Victoria', paid - 200);
      }
      const total = document.createElement('b');
      total.textContent = paid ? '+' + paid.toLocaleString('es-ES') + ' botones' : 'Sin abono';
      receipt.append(total);
      row.append(receipt);
    }
  }
  const status = document.createElement('p');
  if (reward?.status === 'pending') status.textContent = 'Abonando los botones…';
  if (reward?.status === 'retrying') status.textContent = 'Abono pendiente. Se reintentará automáticamente.';
  if (reward?.status === 'failed') status.textContent = 'No se pudo registrar el premio.';
  if (reward?.status === 'skipped') status.textContent = skippedMessage ?? 'Se necesitan al menos dos participantes elegibles con Discord para abonar botones.';
  mount.replaceChildren(heading);
  if (reward?.payouts && Object.values(reward.payouts).some(value => value > 0)) {
    const label = document.createElement('p');
    label.className = 'paid-label';
    label.textContent = 'Botones abonados por jugador';
    mount.append(label);
  }
  if (target === 'drawing-results' && result.length && !winners.length) {
    const noVotes = document.createElement('p');
    noVotes.textContent = 'La partida terminó sin likes y sin ganador.';
    mount.append(noVotes);
  }
  mount.append(rows);
  if (other.childElementCount) mount.append(other);
  if (!result.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No hubo actuaciones o dibujos puntuables.';
    mount.append(empty);
  }
  if (status.textContent) mount.append(status);
}

let topVoteKey;
function renderTopVotes(view) {
  topVoteKey = view.key;
  $('top-vote').hidden = !view.canVote;
  $('top-like').setAttribute('aria-pressed', String(view.value === true));
  $('top-dislike').setAttribute('aria-pressed', String(view.value === false));
  $('top-reveals').classList.toggle('is-finished', Boolean(view.result));
  if (view.result) $('top-history-card').hidden = true;
  showGameResult('tops-results', view.result, 'likes');
}
$('top-like').onclick = () => send('top-vote', { key: topVoteKey, value: true });
$('top-dislike').onclick = () => send('top-vote', { key: topVoteKey, value: false });

let contestTurn;
let contestTicker;
function updateContestClock() {
  if (!contestTurn) return;
  const { phase, candidates, deadline, remaining } = contestTurn;
  const now = Date.now() + clockOffset;
  if (phase === 'selecting' && candidates?.length) {
    const card = $('contest-draw');
    const index = Math.floor(Math.max(0, 3200 - (deadline - now)) / 160) % candidates.length;
    const label = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Sorteando…' : candidates[index];
    if (card.textContent !== label) {
      card.textContent = label;
      fadeGame(card, 140);
    }
  }
  if (phase === 'preparing') {
    const seconds = Math.ceil(Math.max(0, deadline ? deadline - now : remaining ?? 0) / 1000);
    $('contest-clock').textContent = '0:' + String(seconds).padStart(2, '0');
    const video = player?.getVideoData?.();
    if (video?.video_id === state.current?.video && video?.title) $('contest-video').textContent = video.title;
  }
}

function renderKaraokeContest(view) {
  const { phase, singer, singerId, ready, readyCount, onlineCount, deadline } = view;
  const previousTurn = contestTurn;
  contestTurn = view;
  renderKaraokeControls();
  clearInterval(contestTicker);
  if (phase === 'selecting' || phase === 'preparing') contestTicker = setInterval(updateContestClock, 140);
  const showingSinger = phase === 'preparing' || phase === 'singing';
  const newSinger = singerId !== previousTurn?.singerId || !['preparing', 'singing'].includes(previousTurn?.phase);
  $('contest-draw').hidden = phase !== 'selecting';
  $('contest-assignment').hidden = $('current-singer').hidden = !showingSinger;
  $('contest-preparation').hidden = phase !== 'preparing';
  $('contest-clock-label').textContent = deadline ? 'Preparación' : 'Preparación en pausa';
  $('contest-begin').hidden = $('contest-pause').hidden = phase !== 'preparing' || !host();
  $('contest-pause').textContent = deadline ? 'Pausar cuenta' : 'Reanudar cuenta';
  if (showingSinger && newSinger) {
    const performer = state.members.find(member => member.id === singerId);
    const avatar = $('current-singer-avatar');
    avatar.textContent = Array.from(singer ?? '?')[0].toUpperCase();
    if (performer?.avatar) {
      const image = document.createElement('img');
      image.src = performer.avatar;
      image.alt = '';
      avatar.replaceChildren(image);
      image.onerror = () => { avatar.textContent = Array.from(singer ?? '?')[0].toUpperCase(); };
    }
    $('contest-singer-name').textContent = $('current-singer-name').textContent = singer;
    const song = $('contest-video');
    song.href = watchUrl(state.current.video);
    song.textContent = 'esta canción de YouTube';
    fadeGame($('current-singer'));
    fadeGame($('contest-assignment'));
  }
  updateContestClock();
  $('mic').disabled = !canUseMic();
  if (!canUseMic() && micInput) stopMicrophone();
  for (const [id, peer] of peers) applyMix(id, peer);
  $('karaoke-contest').hidden = false;
  $('studio').classList.toggle('contest-finished', phase === 'finished');
  $('studio').classList.toggle('contest-proposals', phase === 'songs' || phase === 'selecting');
  $('studio').classList.toggle('contest-voting', phase === 'rating');
  $('karaoke-reaction-buttons').hidden = phase === 'finished';
  $('karaoke-queue').hidden = true;
  $('karaoke-upload-card').hidden = phase !== 'songs' || ready;
  $('contest-heading').textContent = {
    songs: 'Propón una canción', selecting: '¿Quién canta primero?', preparing: 'Prepárate para cantar', singing: 'Turno de ' + singer, rating: singer ? 'Puntúa a ' + singer : 'Puntúa las actuaciones', finished: 'Partida terminada'
  }[phase];
  $('contest-status').textContent = ({
    songs: (ready ? 'Entregado. ' : 'Pega un enlace o sube el video de la canción que propones. ') +
      readyCount + '/' + onlineCount + ' propuestas entregadas. Puedes probar tu micrófono antes de empezar.',
    selecting: '',
    preparing: singerId === self ? 'Te toca cantar. Puedes activar tu micrófono durante la preparación.' : '',
    singing: singerId === self ? 'Es tu turno. Activa el micrófono y canta tu canción.' : 'Escucha la actuación de ' + singer + '.',
    rating: view.ratingKey ? view.votesReceived + ' de ' + view.votesNeeded + ' votos enviados.' :
      'Envía tus votos para terminar la partida.',
    finished: ''
  })[phase];
  $('contest-song').hidden = phase !== 'songs' || ready;
  renderWaitingPlayers('contest-waiting-players', phase === 'songs');
  $('karaoke-waiting-players').hidden = true;
  $('contest-start').hidden = phase !== 'songs' || !host();
  $('contest-start').disabled = !view.canStart;
  renderContestRating(view);
  showGameResult('karaoke-results', view.result, 'puntos');
}

$('contest-song').onsubmit = event => {
  event.preventDefault();
  const video = parseVideo($('contest-link').value);
  if (video) send('contest-song', { video });
  else notice('Usa un enlace válido de YouTube.');
};
$('contest-pause').onclick = () => send(contestTurn?.deadline ? 'contest-pause' : 'contest-resume');
$('contest-begin').onclick = () => send('contest-begin');
$('contest-start').onclick = () => send('contest-start');

const contestRating = $('contest-rating-form');
const ratingSubmit = $('contest-send-rating');
let ratingSelection;
let ratingRound;

for (let score = 1; score <= 10; score++) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  const face = document.createElement('span');
  radio.type = 'radio';
  radio.name = 'contest-score';
  radio.value = score;
  face.textContent = score;
  label.append(radio, face);
  $('contest-ratings').append(label);
}
contestRating.onchange = () => { ratingSubmit.disabled = !contestRating.elements['contest-score'].value; };
contestRating.onsubmit = event => {
  event.preventDefault();
  const value = Number(contestRating.elements['contest-score'].value);
  if (!ratingSelection || !value || socket?.readyState !== WebSocket.OPEN) return;
  send('contest-rate', { target: ratingSelection.id, key: contestTurn.ratingKey, value });
};

function renderContestRating(view) {
  ratingSelection = view.phase === 'rating' ? view.targets.find(target => target.value === undefined) : undefined;
  const key = ratingSelection ? (view.ratingKey ?? ratingSelection.id) : undefined;
  if (key !== ratingRound) {
    ratingRound = key;
    contestRating.reset();
    ratingSubmit.disabled = true;
  }
  contestRating.hidden = !ratingSelection;
  if (ratingSelection) $('contest-rating-label').textContent = 'Elige una nota para ' + ratingSelection.name;
  else if (view.phase === 'rating') {
    const status = $('contest-status');
    status.textContent += view.targets.length ? ' Voto enviado. Esperando al resto.' : ' Esperando los votos.';
  }
}

const liveReactions = {
  applause: ['👏', 'Aplausos'], hundred: ['💯', 'Cien'], celebrate: ['🎉', 'Celebración'],
  heart: ['💖', 'Corazón'], fire: ['🔥', 'Fuego']
};

for (const [reaction, [emoji, label]] of Object.entries(liveReactions)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = emoji;
  button.onclick = () => send('karaoke-reaction', { reaction });
  $('karaoke-reaction-buttons').append(button);
}

function showKaraokeReaction({ reaction, from }) {
  const item = Object.hasOwn(liveReactions, reaction) && liveReactions[reaction];
  if (!item) return;
  const stream = $('karaoke-reaction-stream');
  if (stream.childElementCount >= 12) stream.firstElementChild.remove();
  const mark = document.createElement('span');
  mark.className = 'karaoke-live-reaction';
  mark.style.setProperty('--reaction-x', (12 + Math.random() * 76) + '%');
  const emoji = document.createElement('strong');
  emoji.textContent = item[0];
  const name = document.createElement('small');
  name.textContent = state?.members.find(member => member.id === from)?.name ?? '';
  mark.append(emoji, name);
  stream.append(mark);
  setTimeout(() => mark.remove(), 2100);
}

