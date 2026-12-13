const names = ['Maya', 'Fibi', 'Luna', 'Mar', 'Nico', 'Sol', 'Dani', 'Ari', 'Noa', 'Emma',
  'Iris', 'Teo', 'Vera', 'Álex', 'Sofi', 'Sam', 'Paz', 'Lía', 'Leo', 'Río'];
const desks = document.getElementById('desks');
const buttons = document.querySelectorAll('[data-scene]');
const template = document.getElementById('desk-template');

function renderScene(scene) {
  const final = scene === 'final';
  document.querySelector('.stage').classList.toggle('is-final', final);
  document.getElementById('question').hidden = final;
  document.getElementById('final').hidden = !final;
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
  }
  const positions = final ? [1, 0, 2] : names.map((_, index) => index);
  desks.replaceChildren(...positions.map(index => {
    const desk = template.content.firstElementChild.cloneNode(true);
    const rank = desk.querySelector('.rank');
    rank.hidden = !final;
    rank.textContent = index + 1 + '.º';
    desk.classList.toggle('is-leader', index === 0);
    desk.querySelector('.avatar').src = '/atelier/thinkie/avatar-' + (index % 8 + 1) + '.webp';
    desk.querySelector('strong').textContent = names[index];
    desk.querySelector('small').textContent = (168 - index * 4) + ' pts';
    return desk;
  }));
  desks.scrollLeft = 0;
}

for (const button of buttons) button.addEventListener('click', () => renderScene(button.dataset.scene));
renderScene('round');
