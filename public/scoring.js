'use strict';

let rewardBalanceLoaded = false;
function showGameResult(target, result, unit, hasWinner) {
  const mount = $(target);
  mount.hidden = !result;
  if (!result) return;
  const heading = document.createElement('h3');
  heading.textContent = 'Resultados';
  const rows = document.createElement('ol');
  const best = result[0]?.score;
  const reward = state?.rewards;
  if (reward?.payouts?.[self] && !rewardBalanceLoaded) {
    rewardBalanceLoaded = true;
    api('/api/cami/saldo').then(data => updateHeaderBalance(data.balance)).catch(() => {});
  }
  for (const player of result) {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = (hasWinner && best > 0 && player.score === best ? '🏆 ' : '') + player.name;
    const totals = document.createElement('span');
    totals.textContent = player.score + ' ' + unit +
      (reward?.payouts?.[player.id] ? ' · +' + reward.payouts[player.id].toLocaleString('es') + ' botones' : '');
    row.append(name, totals);
    rows.append(row);
  }
  const status = document.createElement('p');
  if (reward?.status === 'pending') status.textContent = 'Abonando los botones…';
  if (reward?.status === 'failed') status.textContent = 'No se pudo registrar el premio.';
  if (reward?.status === 'skipped') status.textContent = 'Se necesitan al menos dos participantes elegibles con Discord para abonar botones.';
  mount.replaceChildren(heading, rows, status);
}

let topVoteKey;
function renderTopVotes(view) {
  topVoteKey = view.key;
  $('top-vote').hidden = !view.canVote;
  $('top-like').setAttribute('aria-pressed', String(view.value === true));
  $('top-dislike').setAttribute('aria-pressed', String(view.value === false));
  showGameResult('tops-results', view.result, 'likes', false);
}
$('top-like').onclick = () => send('top-vote', { key: topVoteKey, value: true });
$('top-dislike').onclick = () => send('top-vote', { key: topVoteKey, value: false });

let contestTurn;
function renderKaraokeContest(view) {
  const { phase, singer, singerId, ready, readyCount, targets, deadline } = view;
  contestTurn = view;
  const canSing = phase === 'singing' && singerId === self;
  $('mic').disabled = !canSing;
  if (!canSing && microphone) {
    microphone.stop();
    microphone = null;
    updateMic();
  }
  for (const [id, peer] of peers) peer.audio.muted = phase !== 'singing' || id !== singerId;
  $('karaoke-contest').hidden = false;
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
  showGameResult('karaoke-results', view.result, 'puntos', true);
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
