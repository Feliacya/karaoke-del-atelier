const names = ['Maya', 'Fibi', 'Luna', 'Mar', 'Nico', 'Sol', 'Dani', 'Ari', 'Noa', 'Emma',
  'Iris', 'Teo', 'Vera', 'Álex', 'Sofi', 'Sam', 'Paz', 'Lía', 'Leo', 'Río'];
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

function renderScene(scene, playing = false) {
  const final = scene === 'final';
  document.querySelector('.stage').classList.toggle('is-final', final);
  document.getElementById('question').hidden = final;
  document.getElementById('final').hidden = !final;
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
  }
  const positions = playing ? (final ? [] : [0]) : final ? [1, 0, 2] : names.map((_, index) => index);
  desks.replaceChildren(...positions.map(index => {
    const desk = template.content.firstElementChild.cloneNode(true);
    if (!final) {
      const row = rows[playing ? 3 : Math.floor(index / 5)];
      desk.style.setProperty('--seat-x', (100 * row.x[playing ? 2 : index % 5] / 1672) + '%');
      desk.style.setProperty('--seat-y', (100 * row.y / 941) + '%');
    }
    const rank = desk.querySelector('.rank');
    rank.hidden = !final;
    rank.textContent = index + 1 + '.º';
    desk.classList.toggle('is-leader', index === 0);
    desk.querySelector('.avatar').src = '/atelier/thinkie/avatar-' + (index % 8 + 1) + '.webp';
    desk.querySelector('strong').textContent = playing ? 'Tú' : names[index];
    desk.querySelector('small').textContent = (168 - index * 4) + ' pts';
    return desk;
  }));
  desks.scrollLeft = 0;
}

for (const button of buttons) button.addEventListener('click', () => renderScene(button.dataset.scene));
renderScene('round');

const stage = document.querySelector('.stage');
const play = document.getElementById('play');
const next = document.getElementById('next');
const feedback = document.getElementById('feedback');
const answerButtons = [...document.querySelectorAll('.answers button')];
const helpButtons = [...document.querySelectorAll('[data-help]')];
const clock = document.querySelector('.clock');
const timeTrack = document.querySelector('.time-track');
const finalTitle = document.getElementById('final-title');
const finalScore = document.getElementById('final-score');
const questionTime = 20;
const roundSize = 5;
let game;
let timer;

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

function updateClock(seconds) {
  clock.firstChild.nodeValue = Math.ceil(seconds);
  clock.setAttribute('aria-label', Math.ceil(seconds) + ' segundos');
  timeTrack.style.setProperty('--remaining', (100 * seconds / questionTime) + '%');
}

function showQuestion() {
  const question = game.questions[game.index];
  game.open = true;
  game.deadline = performance.now() + questionTime * 1000;
  document.getElementById('question-title').textContent = question.text;
  const category = document.querySelector('.category');
  category.firstElementChild.hidden = question.category !== 'Ciencia y naturaleza';
  category.lastChild.nodeValue = question.category;
  const round = 1 + Math.floor(game.index / roundSize);
  const position = 1 + game.index % roundSize;
  const progress = document.querySelector('.progress');
  progress.textContent = 'Ronda ' + round + ' · ' + position + '/' + roundSize;
  progress.setAttribute('aria-label', 'Ronda ' + round + ', pregunta ' + position + ' de ' + roundSize);
  for (const [index, button] of answerButtons.entries()) {
    button.disabled = false;
    button.querySelector('strong').textContent = question.answers[index];
    button.parentElement.classList.remove('is-hidden-answer', 'is-correct', 'is-wrong');
  }
  for (const button of helpButtons) button.disabled = game.used.has(button.dataset.help);
  feedback.hidden = true;
  next.hidden = true;
  updateClock(questionTime);
  timer = setInterval(() => {
    const remaining = Math.max(0, (game.deadline - performance.now()) / 1000);
    updateClock(remaining);
    if (remaining === 0) finishQuestion(-1);
  }, 100);
}

function finishQuestion(index) {
  if (!game?.open) return;
  const remaining = Math.max(0, (game.deadline - performance.now()) / 1000);
  if (remaining === 0) index = -1;
  game.open = false;
  clearInterval(timer);
  updateClock(remaining);
  const question = game.questions[game.index];
  const correct = index === question.correct;
  const earned = correct ? 5 + Math.round(5 * Math.min(1, remaining / (questionTime - 3))) : 0;
  game.score += earned;
  game.correct += Number(correct);
  for (const button of [...answerButtons, ...helpButtons]) button.disabled = true;
  answerButtons[question.correct].parentElement.classList.add('is-correct');
  if (index >= 0 && !correct) answerButtons[index].parentElement.classList.add('is-wrong');
  say((correct ? '¡Correcto! +' + earned + ' pts.' : (index < 0 ? 'Se acabó el tiempo. ' : 'Incorrecto. ') + 'Respuesta: ' + question.answers[question.correct] + '.') + ' Total: ' + game.score + ' pts.');
  next.hidden = false;
  next.textContent = game.index === game.questions.length - 1 ? 'Ver resultado' : 'Siguiente';
  next.focus();
}

play.addEventListener('click', async () => {
  play.disabled = true;
  try {
    const response = await fetch('/atelier/thinkie/preguntas-demo.json');
    if (!response.ok) throw new Error('Banco inaccesible');
    const bank = await response.json();
    game = { questions: shuffle(bank).slice(0, 2 * roundSize), index: 0, score: 0, correct: 0, used: new Set() };
    stage.classList.add('is-playing');
    document.querySelector('.view-switch').hidden = true;
    play.hidden = true;
    renderScene('round', true);
    showQuestion();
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
    } else {
      const source = help === 'call' ? 'Thinkie' : 'Público simulado';
      say(source + ' sugiere: ' + question.answers[question.correct] + '.');
    }
  });
}

next.addEventListener('click', () => {
  game.index++;
  if (game.index < game.questions.length) {
    showQuestion();
    answerButtons[0].focus();
    return;
  }
  renderScene('final', true);
  finalTitle.textContent = 'Partida terminada';
  finalScore.textContent = game.correct + '/' + game.questions.length + ' aciertos · ' + game.score + ' pts';
  finalScore.hidden = false;
  play.hidden = false;
  play.disabled = false;
  play.textContent = 'Volver a jugar';
  play.focus();
});
