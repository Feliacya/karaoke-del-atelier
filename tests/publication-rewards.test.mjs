import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

async function editor() {
  const elements = [];
  const posts = [];
  const channelId = '222222222222222222';
  class Element {
    constructor(tag, text = '', className = '') {
      Object.assign(this, { tag, textContent: text, className, children: [], style: {}, value: '', checked: false });
      elements.push(this);
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key, value) { this[key] = value; }
    removeAttribute(key) { delete this[key]; }
    add(option) { this.children.push(option); }
    reportValidity() { return true; }
  }
  const source = fs.readFileSync(new URL('../public/portal.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('async function plushmakerTools('), source.indexOf('async function renderPage('));
  const context = {
    make: (tag, text, cls) => new Element(tag, text, cls),
    document: { createTextNode: text => text },
    Option: class { constructor(text, value) { Object.assign(this, { text, value }); } },
    money: new Intl.NumberFormat('es'),
    URL,
    api: async (url, options) => {
      if (options?.method === 'POST') {
        const payload = JSON.parse(options.body);
        posts.push(payload);
        if (payload.action === 'load') return { message: 'Anuncio previo', reward: { amount: 1000, durationMinutes: 60, expires: 1800000000 } };
        return { sent: true };
      }
      return url.endsWith('/gifs') ? { categories: [] } : { channels: [{ id: channelId, name: 'anuncios' }], guildId: '111111111111111111' };
    }
  };
  vm.createContext(context);
  vm.runInContext(code, context);
  await context.plushmakerTools(new Element('body'));
  const byId = id => elements.find(e => e.id === id);
  const form = elements.find(e => e.tag === 'form');
  const rewardToggle = elements.filter(e => e.tag === 'input' && e.type === 'checkbox')[1];
  const editing = elements.find(e => e.tag === 'details');
  byId('plushmaker-channel').value = channelId;
  byId('plushmaker-message').value = 'Un regalo para todos';
  return { elements, posts, byId, form, rewardToggle, editing };
}

test('publicar permite recompensa opcional y convierte horas y días a minutos', async () => {
  const e = await editor();
  await e.form.onsubmit({ preventDefault() {} });
  assert.equal(e.posts[0].reward, undefined);
  e.rewardToggle.checked = true;
  e.rewardToggle.onchange();
  e.byId('plushmaker-reward-amount').value = '2500';
  e.byId('plushmaker-reward-duration').value = '2';
  await e.form.onsubmit({ preventDefault() {} });
  assert.deepEqual(e.posts[1].reward, { amount: 2500, durationMinutes: 120 });
  e.byId('plushmaker-reward-unit').value = '1440';
  e.byId('plushmaker-reward-unit').onchange();
  assert.equal(e.byId('plushmaker-reward-duration').max, '30');
  await e.form.onsubmit({ preventDefault() {} });
  assert.equal(e.posts[2].reward.durationMinutes, 2880);
});

test('el formulario bloquea cantidades inválidas y plazos mayores a treinta días', async () => {
  const e = await editor();
  e.rewardToggle.checked = true;
  e.byId('plushmaker-reward-amount').value = '-1';
  await e.form.onsubmit({ preventDefault() {} });
  assert.equal(e.posts.length, 0);
  e.byId('plushmaker-reward-amount').value = '1000';
  e.byId('plushmaker-reward-unit').value = '1440';
  e.byId('plushmaker-reward-duration').value = '31';
  await e.form.onsubmit({ preventDefault() {} });
  assert.equal(e.posts.length, 0);
});

test('editar un anuncio conserva su recompensa sin reenviar configuración ni reiniciar plazo', async () => {
  const e = await editor();
  e.rewardToggle.checked = true;
  e.editing.open = true;
  e.editing.ontoggle();
  assert.equal(e.rewardToggle.disabled, true);
  e.byId('plushmaker-message-id').value = '123456789012345678';
  const load = e.elements.find(e => e.textContent === 'Cargar mensaje');
  await load.onclick();
  await e.form.onsubmit({ preventDefault() {} });
  assert.equal(e.posts.at(-1).action, 'edit');
  assert.equal(e.posts.at(-1).reward, undefined);
});
