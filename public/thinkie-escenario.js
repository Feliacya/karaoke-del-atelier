const thinkieRoomMode = new URLSearchParams(location.search).has('sala');
const names = ['Maya', 'Fibi', 'Luna', 'Mar', 'Nico', 'Sol', 'Dani', 'Ari', 'Noa', 'Emma',
  'Iris', 'Teo', 'Vera', 'Álex', 'Sofi', 'Sam', 'Paz', 'Lía', 'Leo', 'Río'];
const categoryColors = { ani: 337, anm: 76, art: 322, cie: 135, cin: 354, cul: 216, dep: 24, geo: 168, his: 27, mus: 273, tec: 194, vjg: 240 };
const desks = document.getElementById('desks');
const buttons = document.querySelectorAll('[data-scene]');
const template = document.getElementById('desk-template');
// Coordinates of the nameplates in the 1672 × 941 stage image.
const rows = [
  { x: [503, 661, 836, 1010, 1169], y: 245 },
  { x: [460, 645, 837, 1028, 1215], y: 313 },
  { x: [408, 623, 836, 1054, 1261], y: 397 },
  { x: [338, 587, 837, 1086, 1337], y: 518 },
];

function thinkieAvatar(player, className) {
  const fallback = document.createElement('span');
  fallback.className = className + ' avatar-initials';
  fallback.setAttribute('aria-hidden', 'true');
  fallback.textContent = player?.name?.trim().split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join('').toLocaleUpperCase('es') || '–';
  if (!player?.avatar) return fallback;
  const image = document.createElement('img');
  image.className = className;
  image.alt = '';
  image.addEventListener('error', () => image.replaceWith(fallback), { once: true });
  image.src = player.avatar;
  return image;
}

function renderScene(scene, playing = false, contestants) {
  const final = scene === 'final';
  document.querySelector('.stage').classList.toggle('is-final', final);
  document.getElementById('question').hidden = final;
  document.getElementById('final').hidden = !final;
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
  }
  const positions = contestants ? contestants.slice(0, final ? 3 : 20).map((_, index) => index) :
    playing ? [0] : final ? [1, 0, 2] : names.map((_, index) => index);
  desks.replaceChildren(...positions.map(index => {
    const contestant = contestants?.[index];
    const seat = contestant?.seat ?? (playing ? 17 : index);
    const desk = template.content.firstElementChild.cloneNode(true);
    if (!final) {
      const row = rows[Math.floor(seat / 5)];
      desk.style.setProperty('--seat-x', (100 * row.x[seat % 5] / 1672) + '%');
      desk.style.setProperty('--seat-y', (100 * row.y / 941) + '%');
    }
    if (final) desk.dataset.place = contestants ? index + 1 : playing ? 1 : index + 1;
    const rank = desk.querySelector('.rank');
    rank.hidden = !final;
    rank.textContent = index + 1 + '.º';
    desk.classList.toggle('is-leader', index === 0);
    desk.classList.toggle('is-eliminated', Boolean(contestant && contestant.eliminated < rounds));
    const avatar = desk.querySelector('.avatar');
    if (contestant) avatar.replaceWith(thinkieAvatar(contestant, 'avatar'));
    else avatar.src = '/atelier/thinkie/avatar-' + (index % 8 + 1) + '.webp';
    desk.querySelector('strong').textContent = contestant?.name ?? (playing ? 'Tú' : names[index]);
    desk.querySelector('small').textContent = (contestant?.score ?? (playing ? game.score : 168 - index * 4)) + ' pts';
    return desk;
  }));
  desks.scrollLeft = 0;
}


const stage = document.querySelector('.stage');
const play = document.getElementById('play');
const questionPanel = document.getElementById('question');
const phase = document.getElementById('phase');
const phaseArt = document.getElementById('phase-art');
const phaseSign = document.getElementById('phase-sign');
const artRoot = '/atelier/thinkie/ui/';
const positions = document.getElementById('positions');
const callCard = document.getElementById('call-card');
const contestStatus = document.getElementById('contest-status');
const answered = document.getElementById('answered');
const currentScore = document.getElementById('current-score');
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const feedback = document.getElementById('feedback');
const answerButtons = [...document.querySelectorAll('.answers button')];
const helpButtons = [...document.querySelectorAll('[data-help]')];
const clock = document.querySelector('.clock');
const timeFill = document.querySelector('.time-track span');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finalTitle = document.getElementById('final-title');
const finalScore = document.getElementById('final-score');
const rounds = 5;
const roundSize = 5;
let game;
let deadlineTimer;
let clockFrame;

if (thinkieRoomMode) {
  stage.classList.add('room-mode');
  const connection = document.getElementById('thinkie-connection');
  connection.hidden = false;
  if (parent === window) connection.textContent = 'Abre la sala desde Juegos del Atelier.';
} else {
  play.hidden = false;
  document.querySelector('.view-switch').hidden = false;
  for (const button of buttons) button.addEventListener('click', () => renderScene(button.dataset.scene));
  document.getElementById('round-winner-avatar').append(
    thinkieAvatar({ avatar: '/atelier/thinkie/avatar-1.webp' }, 'winner-avatar'));
  renderScene('round');
}

function shuffle(items) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function say(message) {
  feedback.hidden = false;
  feedback.querySelector('p').textContent = message;
}

function updateClock(seconds, duration = game.seconds) {
  const wholeSeconds = String(Math.ceil(seconds));
  if (clock.firstChild.nodeValue !== wholeSeconds) {
    clock.firstChild.nodeValue = wholeSeconds;
    clock.setAttribute('aria-label', wholeSeconds + ' segundos');
  }
  const fraction = (reducedMotion.matches ? Number(wholeSeconds) : seconds) / duration;
  timeFill.style.transform = 'scaleX(' + fraction + ')';
  timeFill.classList.toggle('is-urgent', seconds <= 3);
}

function tickClock() {
  updateClock(Math.max(0, (game.deadline - performance.now()) / 1000));
  clockFrame = requestAnimationFrame(tickClock);
}

function showQuestion() {
  const question = game.questions[game.index];
  questionPanel.hidden = false;
  contestStatus.hidden = false;
  answered.textContent = '0/1 respondieron';
  game.open = true;
  game.seconds = question.seconds;
  game.deadline = performance.now() + game.seconds * 1000;
  document.getElementById('question-title').textContent = question.text;
  const category = document.querySelector('.category');
  category.firstElementChild.src = artRoot + 'ui_category_' + question.categoryCode + '_128.webp';
  category.lastChild.nodeValue = question.category;
  const round = 1 + Math.floor(game.index / roundSize);
  const position = 1 + game.index % roundSize;
  const progress = document.querySelector('.progress');
  progress.textContent = 'Ronda ' + round + ' · ' + position + '/' + roundSize;
  progress.setAttribute('aria-label', 'Ronda ' + round + ', pregunta ' + position + ' de ' + roundSize);
  for (const [index, button] of answerButtons.entries()) {
    button.disabled = false;
    button.querySelector('strong').textContent = question.answers[index];
    button.querySelector('kbd').textContent = index + 1;
    button.parentElement.classList.remove('is-hidden-answer', 'is-correct', 'is-wrong', 'is-suggested', 'is-selected');
  }
  for (const button of helpButtons) button.disabled = game.used.has(button.dataset.help);
  feedback.hidden = true;
  callCard.hidden = true;
  updateClock(game.seconds);
  clockFrame = requestAnimationFrame(tickClock);
  deadlineTimer = setTimeout(() => finishQuestion(-1), Math.max(0, game.deadline - performance.now()));
}

async function finishQuestion(index) {
  if (!game?.open) return;
  const remaining = Math.max(0, (game.deadline - performance.now()) / 1000);
  if (remaining === 0) index = -1;
  game.open = false;
  clearTimeout(deadlineTimer);
  cancelAnimationFrame(clockFrame);
  updateClock(remaining);
  const question = game.questions[game.index];
  const correct = index === question.correct;
  const earned = correct ? 5 + Math.round(4 * Math.min(1, remaining / Math.max(1, game.seconds - 1))) + 1 : 0;
  game.score += earned;
  desks.querySelector('.lectern small').textContent = game.score + ' pts';
  game.correct += Number(correct);
  game.totalTime += game.seconds - remaining;
  currentScore.textContent = game.score;
  answered.textContent = (index >= 0 ? '1' : '0') + '/1 respondieron';
  callCard.hidden = true;
  for (const [position, button] of answerButtons.entries()) {
    button.parentElement.classList.remove('is-hidden-answer', 'is-suggested');
    button.parentElement.classList.toggle('is-selected', index === position);
    button.querySelector('kbd').textContent = index === position ? '100%' : '0%';
  }
  for (const button of [...answerButtons, ...helpButtons]) button.disabled = true;
  answerButtons[question.correct].parentElement.classList.add('is-correct');
  if (index >= 0 && !correct) answerButtons[index].parentElement.classList.add('is-wrong');
  say((correct ? '¡Correcto! +' + earned + ' pts.' : (index < 0 ? 'Se acabó el tiempo. ' : 'Incorrecto. ') + 'Respuesta: ' + question.answers[question.correct] + '.') + ' Total: ' + game.score + ' pts.');
  await wait(1800);
  feedback.hidden = true;
  document.getElementById('board-progress').textContent = 'Ronda ' + (1 + Math.floor(game.index / roundSize)) + '/' + rounds + ' · Pregunta ' + (1 + game.index % roundSize) + '/' + roundSize;
  document.getElementById('board-score').textContent = game.score;
  document.getElementById('board-time').textContent = game.totalTime.toLocaleString('es', { maximumFractionDigits: 1 }) + ' s';
  document.getElementById('board-correct').textContent = game.correct + '/' + (game.index + 1);
  positions.hidden = false;
  await wait(3200);
  positions.hidden = true;
  await advance();
}

play.addEventListener('click', async () => {
  if (thinkieRoomMode) return;
  play.disabled = true;
  try {
    const response = await fetch('/atelier/thinkie/preguntas-demo.json?v=salas');
    if (!response.ok) throw new Error('Banco inaccesible');
    const bank = await response.json();
    if (bank.length < rounds * roundSize) throw new Error('Banco incompleto');
    game = { questions: Array.from({ length: rounds }, (_, level) => shuffle(bank.filter(q => q.difficulty === level + 1)).slice(0, roundSize)).flat(), index: 0, score: 0, correct: 0, totalTime: 0, roundStart: 0, used: new Set() };
    contestStatus.hidden = true;
    currentScore.textContent = 0;
    feedback.hidden = true;
    stage.classList.add('is-playing');
    stage.classList.remove('grand-final');
    stage.style.removeProperty('--category-hue');
    document.querySelector('.view-switch').hidden = true;
    play.hidden = true;
    renderScene('round', true);
    for (const number of [3, 2, 1]) {
      await showPhase('¡Todos listos!', number, '1 concursante', 800, 'ui_countdown_' + number, 'countdown');
    }
    await showPhase('Thinkie', '¡Al aire!', '', 1000, 'ui_on_air_lightbox', 'on-air');
    await prepareQuestion();
  } catch {
    play.disabled = false;
    play.textContent = 'Reintentar partida';
    renderScene('round');
    say('No se pudieron cargar las preguntas. Intenta de nuevo.');
  }
});

for (const [index, button] of answerButtons.entries()) {
  button.addEventListener('click', () => finishQuestion(index));
}
document.addEventListener('keydown', event => {
  if (!game?.open || event.altKey || event.ctrlKey || event.metaKey || !/^[1-4]$/.test(event.key)) return;
  const answer = answerButtons[Number(event.key) - 1];
  if (!answer.disabled) answer.click();
});

for (const button of helpButtons) {
  button.addEventListener('click', () => {
    if (!game?.open || performance.now() >= game.deadline) return;
    const help = button.dataset.help;
    game.used.add(help);
    button.disabled = true;
    const question = game.questions[game.index];
    if (help === 'half') {
      const wrong = shuffle([0, 1, 2, 3].filter(index => index !== question.correct));
      for (const index of wrong.slice(0, 2)) {
        answerButtons[index].disabled = true;
        answerButtons[index].parentElement.classList.add('is-hidden-answer');
      }
      say('50/50: quedan dos opciones.');
    } else if (help === 'call') {
      callCard.querySelector('p').textContent = 'Creo que es ' + question.answers[question.correct] + '.';
      callCard.hidden = false;
      answerButtons[question.correct].parentElement.classList.add('is-suggested');
    } else {
      say('Público simulado sugiere: ' + question.answers[question.correct] + '.');
    }
  });
}

async function showPhase(label, title, detail, duration, art = '', kind = 'summary') {
  phase.dataset.kind = kind;
  for (const animation of phaseSign.getAnimations()) animation.cancel();
  phaseArt.hidden = !art;
  if (art) phaseArt.src = artRoot + art + '.webp';
  questionPanel.hidden = true;
  document.getElementById('phase-label').textContent = label;
  document.getElementById('phase-title').textContent = title;
  document.getElementById('phase-detail').textContent = detail;
  phase.hidden = false;
  if (!reducedMotion.matches && (kind === 'countdown' || kind === 'on-air')) {
    phaseSign.animate([
      { transform: 'scale(.62) rotate(-7deg)', opacity: 0, offset: 0 },
      { transform: 'scale(1.1) rotate(2deg)', opacity: 1, offset: .66 },
      { transform: 'scale(1) rotate(0)', opacity: 1 },
    ], { duration: 340, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  await wait(duration);
  phase.hidden = true;
}

async function prepareQuestion() {
  const round = 1 + Math.floor(game.index / roundSize);
  const position = 1 + game.index % roundSize;
  const question = game.questions[game.index];
  stage.classList.toggle('grand-final', round === rounds);
  stage.style.setProperty('--category-hue', categoryColors[question.categoryCode] ?? 184);
  await showPhase('Ronda ' + round + ' · Pregunta ' + position + '/' + roundSize,
    question.category, question.categoryDescription + ' · ¡Prepárate!', 1700,
    'ui_category_' + question.categoryCode + '_128', 'category');
  showQuestion();
}

async function advance() {
  game.index++;
  if (game.index % roundSize === 0) {
    const roundPoints = game.score - game.roundStart;
    const bonus = roundPoints > 0 ? 5 : 0;
    game.score += bonus;
    game.roundStart = game.score;
    currentScore.textContent = game.score;
    questionPanel.hidden = true;
    const winner = document.getElementById('round-winner');
    document.getElementById('round-winner-title').textContent = bonus ? 'Ganador de la ronda ' + game.index / roundSize : 'Ronda ' + game.index / roundSize + ' sin ganador';
    document.getElementById('round-winner-name').textContent = bonus ? 'Tú' : 'Sin aciertos';
    document.getElementById('round-winner-points').textContent = roundPoints + ' pts en esta ronda';
    document.getElementById('round-winner-bonus').textContent = bonus ? '+5 de bonificación' : '';
    document.getElementById('round-ranking-score').textContent = roundPoints + ' pts';
    winner.hidden = false;
    await wait(5900);
    winner.hidden = true;
  }
  if (game.index < game.questions.length) {
    await prepareQuestion();
    return;
  }
  contestStatus.hidden = true;
  renderScene('final', true);
  finalTitle.textContent = 'Partida terminada';
  finalScore.textContent = game.correct + '/' + game.questions.length + ' aciertos · ' + game.score + ' pts';
  finalScore.hidden = false;
  document.getElementById('final-ranking-score').textContent = game.score + ' pts';
  document.getElementById('final-ranking').hidden = false;
  play.hidden = false;
  play.disabled = false;
  play.textContent = 'Volver a jugar';
  play.focus();
}
