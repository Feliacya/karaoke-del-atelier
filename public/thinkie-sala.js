'use strict';

if (thinkieRoomMode && parent !== window) {
  const connection = document.getElementById('thinkie-connection');
  const lobby = document.getElementById('thinkie-lobby');
  const lobbyStatus = document.getElementById('thinkie-lobby-status');
  const roster = document.getElementById('thinkie-roster');
  const start = document.getElementById('thinkie-start');
  const share = document.getElementById('thinkie-share');
  const shareLink = document.getElementById('thinkie-share-link');
  const winnerPanel = document.getElementById('round-winner');
  const finalPanel = document.getElementById('final');
  const finalRanking = document.getElementById('final-ranking');
  const board = positions.querySelector('tbody');
  let snapshot;
  let offset = 0;
  let renderedPhase;
  let countdownNumber;
  let frame;
  let connected = false;
  let pendingAnswer = false;


  function dispatch(type, fields = {}) {
    parent.postMessage({ type, ...fields }, location.origin);
  }

  function textElement(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function drawRankList(target, players, points, payouts) {
    target.replaceChildren(...players.map((player, index) => {
      const row = document.createElement('li');
      row.append(textElement('b', index + 1, 'place'), thinkieAvatar(player, 'ranking-avatar'),
        textElement('span', player.name), textElement('strong', points(player) + ' pts'));
      const paid = payouts?.[player.id];
      if (Number.isSafeInteger(paid)) {
        const reason = paid === 500 ? 'Victoria' : 'Participación';
        row.append(textElement('small', paid ? reason + ' · +' + paid.toLocaleString('es-ES') + ' botones' : 'Sin abono', 'thinkie-receipt'));
      }
      return row;
    }));
  }

  function updateLobby(view, members, host, visibility) {
    const currentHost = members.find(member => member.id === host);
    const online = members.filter(member => member.online);
    lobbyStatus.textContent = online.length + '/20 · ' + (visibility === 'private' ? 'Privada' : 'Pública') +
      ' · ' + (host === view.self ? 'Eres anfitrión' :
        currentHost?.online ? 'Esperando a ' + currentHost.name : 'Esperando que vuelva el anfitrión');
    roster.replaceChildren(...members.map(member => {
      const row = document.createElement('li');
      const label = !member.online ? 'Desconectado' : member.id === host ? 'Anfitrión' : '';
      row.append(thinkieAvatar(member, 'ranking-avatar'), textElement('span', member.name), textElement('small', label));
      return row;
    }));
    start.hidden = host !== view.self;
    start.disabled = !connected;
  }

  function setPhaseCard(kind, label, title, detail, art) {
    phase.dataset.kind = kind;
    phaseArt.hidden = !art;
    if (art) phaseArt.src = artRoot + art + '.webp';
    document.getElementById('phase-label').textContent = label;
    document.getElementById('phase-title').textContent = title;
    document.getElementById('phase-detail').textContent = detail;
    phase.hidden = false;
    for (const animation of phaseSign.getAnimations()) animation.cancel();
    if (!reducedMotion.matches && (kind === 'countdown' || kind === 'on-air')) {
      phaseSign.animate([{ opacity: 0, scale: '.62' }, { opacity: 1, scale: '1.08', offset: .67 },
        { opacity: 1, scale: '1' }], { duration: 340, easing: 'ease-out' });
    }
  }

  function displayRoundWinner(summary, round) {
    const { winner, top, eliminated } = summary;
    document.getElementById('round-winner-title').textContent = winner ?
      'Ganador de la ronda ' + round : 'Ronda ' + round + ' sin ganador';
    const winnerAvatar = document.getElementById('round-winner-avatar');
    winnerAvatar.hidden = !winner;
    winnerAvatar.replaceChildren(...(winner ? [thinkieAvatar(winner, 'winner-avatar')] : []));
    document.getElementById('round-winner-name').textContent = winner?.name || 'Sin aciertos';
    document.getElementById('round-winner-points').textContent = winner ? winner.points + ' pts en esta ronda' : '';
    document.getElementById('round-winner-bonus').textContent = winner ? '+5 de bonificación' : '';
    document.getElementById('round-eliminated').textContent = eliminated.join(', ') || 'Sin eliminaciones';
    drawRankList(document.getElementById('round-ranking'), top, player => player.points);
    winnerPanel.hidden = false;
  }

  function renderBoard(view) {
    document.getElementById('board-progress').textContent = 'Ronda ' + view.round + '/5 · Pregunta ' + view.position + '/5';
    board.replaceChildren(...view.players.map((player, index) => {
      const row = document.createElement('tr');
      const place = document.createElement('td');
      place.append(textElement('b', index + 1, 'place'));
      const name = document.createElement('th');
      name.scope = 'row';
      name.append(thinkieAvatar(player, 'ranking-avatar'), document.createTextNode(' ' + player.name));
      row.classList.toggle('is-self', player.id === view.self);
      row.append(place, name, textElement('td', player.score),
        textElement('td', (player.time / 1000).toLocaleString('es', { maximumFractionDigits: 1 }) + ' s'),
        textElement('td', player.correct + '/' + (view.index + 1)));
      return row;
    }));
    positions.hidden = false;
  }

  function renderQuestion(view) {
    document.getElementById('question-title').textContent = view.text;
    const category = document.querySelector('.category');
    category.firstElementChild.src = artRoot + 'ui_category_' + view.categoryCode + '_128.webp';
    category.lastChild.nodeValue = view.category;
    const progress = document.querySelector('.progress');
    progress.textContent = 'Ronda ' + view.round + ' · ' + view.position + '/5';
    progress.setAttribute('aria-label', 'Ronda ' + view.round + ', pregunta ' + view.position + ' de 5');
    const revealed = Number.isInteger(view.correct);
    const total = view.counts?.reduce((sum, count) => sum + count, 0) || 0;
    for (const [index, button] of answerButtons.entries()) {
      const blocked = !revealed && view.hiddenOptions.includes(index);
      button.disabled = !connected || !view.canAnswer || pendingAnswer || blocked;
      button.querySelector('strong').textContent = view.answers[index];
      button.querySelector('kbd').textContent = revealed ? (total ? Math.round(100 * view.counts[index] / total) : 0) + '%' : index + 1;
      button.parentElement.classList.toggle('is-hidden-answer', blocked);
      button.parentElement.classList.toggle('is-correct', view.correct === index);
      button.parentElement.classList.toggle('is-wrong', revealed && view.ownAnswer?.choice === index && view.correct !== index);
      button.parentElement.classList.toggle('is-selected', view.ownAnswer?.choice === index);
      button.parentElement.classList.toggle('is-suggested', view.canAnswer && view.call === index);
    }
    for (const button of helpButtons) button.disabled = !connected || !view.canAnswer || pendingAnswer || view.used.includes(button.dataset.help);
    callCard.hidden = !(view.canAnswer && Number.isInteger(view.call));
    if (!callCard.hidden) callCard.querySelector('p').textContent = 'Creo que es ' + view.answers[view.call] + '.';
    feedback.hidden = true;
    if (revealed) {
      const answer = view.ownAnswer;
      const spectator = view.players.find(player => player.id === view.self)?.eliminated !== 5;
      say(spectator ? 'Respuesta: ' + view.answers[view.correct] + '.' : answer?.choice === view.correct ?
        '¡Correcto! +' + answer.points + ' pts.' : (answer ? 'Incorrecto. ' : 'Sin respuesta. ') + 'Respuesta: ' + view.answers[view.correct] + '.');
    } else if (view.ownAnswer) say('Respuesta registrada. Esperando a los demás.');
    else if (view.audience && view.canAnswer) {
      const votes = view.audience.reduce((sum, n) => sum + n, 0);
      say(votes ? 'Público · ' + view.audience.map((n, index) => 'ABCD'[index] + ' ' + Math.round(100 * n / votes) + '%').join(' · ') :
        'El público aún no tiene respuestas.');
    } else if (view.players.find(player => player.id === view.self)?.eliminated !== 5) say('Estás viendo la partida desde las gradas.');
    questionPanel.hidden = false;
  }

  function refreshClock() {
    const view = snapshot;
    if (!connected || !view) return;
    const remaining = Math.max(0, (view.deadline - Date.now() - offset) / 1000);
    if (view.phase === 'countdown') {
      const number = Math.max(1, Math.min(3, Math.ceil(remaining / .8)));
      if (number !== countdownNumber) {
        countdownNumber = number;
        setPhaseCard('countdown', '¡Todos listos!', number, view.players.length + (view.players.length === 1 ? ' concursante' : ' concursantes'),
          'ui_countdown_' + number);
      }
    }
    if (view.phase === 'question') updateClock(remaining, view.seconds);
    frame = requestAnimationFrame(refreshClock);
  }

  function renderRoom({ view, members, host, moderation, visibility, offset: serverOffset, rewards }) {
    document.getElementById('thinkie-moderate').hidden = !moderation || host !== view.self || members.length < 2;
    connected = true;
    clearInterval(readyTimer);
    connection.hidden = true;
    offset = serverOffset;
    snapshot = view;
    pendingAnswer = false;
    const key = view.phase + ':' + (view.token ?? '');
    const changed = key !== renderedPhase;
    renderedPhase = key;
    cancelAnimationFrame(frame);
    const inRoom = view.phase === 'waiting';
    const finished = view.phase === 'finished';
    const questionVisible = ['question', 'reveal', 'positions'].includes(view.phase);
    lobby.hidden = !inRoom;
    if (changed) {
      renderScene(finished ? 'final' : 'round', true, view.players ?? []);
      phase.hidden = true;
      winnerPanel.hidden = true;
      positions.hidden = true;
      countdownNumber = null;
    }
    finalPanel.hidden = !finished;
    questionPanel.hidden = !questionVisible;
    stage.classList.toggle('is-playing', !inRoom);
    stage.classList.toggle('grand-final', view.round === 5 || finished);
    stage.style.setProperty('--category-hue', categoryColors[view.categoryCode] ?? 184);
    play.hidden = !finished;
    play.disabled = !connected;
    play.classList.toggle('room-replay', finished);
    play.textContent = 'Volver a jugar';
    contestStatus.hidden = !questionVisible;
    if (inRoom) {
      updateLobby(view, members, host, visibility);
      return;
    }
    if (finished) {
      finalTitle.textContent = view.players[0] ? '¡' + view.players[0].name + ' ganó Thinkie!' : 'Partida terminada';
      finalScore.hidden = true;
      finalRanking.hidden = false;
      drawRankList(finalRanking, view.players, player => player.score, rewards?.payouts);
      const payoutStatus = document.getElementById('thinkie-payout');
      payoutStatus.textContent = ({
        pending: 'Abonando los botones…',
        retrying: 'Abono pendiente. Se reintentará automáticamente.',
        failed: 'No se pudo registrar el premio.',
        skipped: 'Los premios requieren al menos dos participantes con Discord.'
      })[rewards?.status] ?? '';
      payoutStatus.hidden = !payoutStatus.textContent;
      return;
    }
    if (changed && view.phase === 'on-air') setPhaseCard('on-air', 'Thinkie', '¡Al aire!', '', 'ui_on_air_lightbox');
    if (changed && view.phase === 'category') setPhaseCard('category',
      'Ronda ' + view.round + ' · Pregunta ' + view.position + '/5', view.category, view.categoryDescription + ' · ¡Prepárate!',
      'ui_category_' + view.categoryCode + '_128');
    if (changed && view.phase === 'round-summary') displayRoundWinner(view.summary, view.round);
    if (questionVisible) {
      currentScore.textContent = view.players.find(player => player.id === view.self)?.score ?? 0;
      answered.textContent = view.answered + '/' + view.active + ' respondieron';
      renderQuestion(view);
      if (view.phase === 'positions') renderBoard(view);
    }
    if (view.phase === 'question' || view.phase === 'countdown') refreshClock();
  }

  // The solo prototype and the room share the same stage, but room inputs
  // must go through the parent connection and be validated by the server.
  play.addEventListener('click', event => {
    event.stopImmediatePropagation();
    if (connected) dispatch('thinkie-replay');
  }, true);
  start.addEventListener('click', () => dispatch('thinkie-start'));
  share.addEventListener('click', () => dispatch('thinkie-share'));
  document.getElementById('thinkie-moderate').onclick = () => dispatch('thinkie-moderate');
  if (location.hostname.endsWith('.discordsays.com')) {
    document.documentElement.classList.add('embedded-stage');
    document.querySelector('.exit-link').textContent='Volver a juegos';
  }
  document.querySelector('.exit-link').addEventListener('click', event => {
    event.preventDefault();
    dispatch('thinkie-exit');
  });
  for (const [choice, button] of answerButtons.entries()) {
    button.addEventListener('click', event => {
      event.stopImmediatePropagation();
      if (!connected || !snapshot?.canAnswer || pendingAnswer) return;
      pendingAnswer = true;
      for (const control of [...answerButtons, ...helpButtons]) control.disabled = true;
      dispatch('thinkie-answer', { choice, token: snapshot.token });
    }, true);
  }
  for (const button of helpButtons) {
    button.addEventListener('click', event => {
      event.stopImmediatePropagation();
      if (connected && snapshot?.canAnswer && !pendingAnswer) {
        button.disabled = true;
        dispatch('thinkie-help', { help: button.dataset.help, token: snapshot.token });
      }
    }, true);
  }
  document.addEventListener('keydown', event => {
    if (!snapshot?.canAnswer || event.altKey || event.ctrlKey || event.metaKey || !/^[1-4]$/.test(event.key)) return;
    const answer = answerButtons[Number(event.key) - 1];
    if (!answer.disabled) answer.click();
  });
  window.addEventListener('message', async event => {
    if (event.source !== parent || event.origin !== location.origin) return;
    if (event.data?.type === 'thinkie-view') renderRoom(event.data);
    if (event.data?.type === 'thinkie-disconnected') {
      connected = false;
      cancelAnimationFrame(frame);
      for (const control of [...answerButtons, ...helpButtons, start, play]) control.disabled = true;
      connection.hidden = false;
      connection.textContent = 'Reconectando con la sala…';
    }
    if (event.data?.type === 'thinkie-link') {
      shareLink.value = event.data.link;
      shareLink.hidden = false;
      shareLink.scrollLeft = 0;
      try {
        await navigator.clipboard.writeText(shareLink.value);
        share.textContent = 'Enlace copiado';
      } catch {
        shareLink.select();
      }
    }
  });

  const wrapper = document.createElement('div');
  wrapper.className = 'table-scroll';
  positions.querySelector('table').before(wrapper);
  wrapper.append(positions.querySelector('table'));
  const readyTimer = setInterval(() => dispatch('thinkie-ready'), 1000);
  dispatch('thinkie-ready');
}

