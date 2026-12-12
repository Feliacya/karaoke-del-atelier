'use strict';

let rewardBalanceLoaded = false;
function showGameResult(target, result, unit) {
  const mount = $(target);
  mount.hidden = !result;
  if (!result) return;
  const heading = document.createElement('h3');
  const rows = document.createElement('ol');
  rows.className = 'game-podium';
  const other = document.createElement('ol');
  other.className = 'podium-others';
  const best = result[0]?.score;
  const winners = best > 0 ? result.filter(player => player.score === best) : [];
  heading.textContent = winners.length > 1 ? 'Empate en el primer puesto' :
    winners.length === 1 ? '¡Ganó ' + winners[0].name + '!' : 'Resultados de la partida';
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
    totals.textContent = player.score + ' ' + (player.score === 1 ? (unit === 'likes' ? 'like' : 'punto') : unit);
    if (index < 3) {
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
    if (reward?.payouts?.[player.id]) {
      const amount = document.createElement('small');
      amount.className = 'podium-reward';
      amount.textContent = '+' + reward.payouts[player.id].toLocaleString('es') + ' botones';
      row.append(amount);
    }
  }
  const status = document.createElement('p');
  if (reward?.status === 'pending') status.textContent = 'Abonando los botones…';
  if (reward?.status === 'retrying') status.textContent = 'Abono pendiente. Se reintentará automáticamente.';
  if (reward?.status === 'failed') status.textContent = 'No se pudo registrar el premio.';
  if (reward?.status === 'skipped') status.textContent = 'Se necesitan al menos dos participantes elegibles con Discord para abonar botones.';
  mount.replaceChildren(heading);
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
function renderKaraokeContest(view) {
  const { phase, singer, singerId, ready, readyCount, targets, deadline } = view;
  contestTurn = view;
  const canSing = phase === 'singing' && singerId === self;
  $('mic').disabled = !canSing;
  if (!canSing && microphone) stopMicrophone();
  for (const [id, peer] of peers) peer.audio.muted = phase !== 'singing' || id !== singerId;
  $('karaoke-contest').hidden = false;
  $('studio').classList.toggle('contest-finished', phase === 'finished');
  $('karaoke-queue').hidden = true;
  $('contest-heading').textContent = {
    songs: 'Propón una canción', singing: 'Turno de ' + singer, rating: 'Puntúa las actuaciones', finished: 'Partida terminada'
  }[phase];
  $('contest-status').textContent = ({
    songs: (ready ? 'Tu canción está confirmada. ' : '') + readyCount + ' propuestas listas.',
    singing: singerId === self ? 'Es tu turno. Activa el micrófono y canta tu canción.' : 'Escucha la actuación de ' + singer + '.',
    rating: 'Elige una nota del 1 al 10 para cada actuación. La votación se cierra en dos minutos.',
    finished: ''
  })[phase];
  $('contest-song').hidden = phase !== 'songs';
  $('contest-start').hidden = phase !== 'songs' || !host();
  $('contest-finish-song').hidden = phase !== 'singing' || (!host() && singerId !== self);
  $('contest-close').hidden = phase !== 'rating' || !host();
  $('contest-close').disabled = !view.canClose || Boolean(deadline && deadline < Date.now() + clockOffset);
  const options = $('contest-ratings');
  if (phase !== 'rating') options.replaceChildren();
  else {
    const focus = document.activeElement?.dataset?.target;
    options.replaceChildren(...targets.map(target => {
      const label = document.createElement('label');
      label.textContent = target.name;
      const select = document.createElement('select');
      select.dataset.target = target.id;
      select.add(new Option('Elige una nota', ''));
      select.options[0].disabled = true;
      for (let score = 1; score <= 10; score++) select.add(new Option(score, score));
      select.value = target.value ?? '';
      select.onchange = () => send('contest-rate', { target: target.id, value: Number(select.value) });
      label.append(select);
      return label;
    }));
    if (focus) options.querySelector('[data-target="' + CSS.escape(focus) + '"]')?.focus();
  }
  showGameResult('karaoke-results', view.result, 'puntos');
}

$('contest-song').onsubmit = event => {
  event.preventDefault();
  const video = parseVideo($('contest-link').value);
  if (video) send('contest-song', { video });
  else notice('Usa un enlace válido de YouTube.');
};
$('contest-start').onclick = () => send('contest-start');
$('contest-finish-song').onclick = () => command('contest-finish-song');
$('contest-close').onclick = () => send('contest-close');
