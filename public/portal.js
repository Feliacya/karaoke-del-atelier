'use strict';
if (location.hostname.endsWith(".discordsays.com")) document.documentElement.classList.add("activity");

const find = id => document.getElementById(id);
const path = location.pathname;
const money = new Intl.NumberFormat('es');
const sections = [
  ['/perfil', 'Perfil', 'profile'], ['/reglas', 'Reglas', 'rules'], ['/juegos', 'Juegos', 'games'], ['/rankings', 'Rankings', 'rankings'],
  ['/comandos', 'Comandos', 'commands'], ['/roles', 'Roles', 'roles'], ['/boosters', 'Boosters', 'boosters'], ['/tienda', 'Tienda', 'store']
];
const iconPaths = {
  profile: 'M15.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2',
  rules: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 5h6m-6 4h6m-6 4h6',
  games: 'M7.5 8h9a4 4 0 0 1 3.9 3.2l1.1 5.2a2 2 0 0 1-3.4 1.8l-2.3-2.4H8.2l-2.3 2.4a2 2 0 0 1-3.4-1.8l1.1-5.2A4 4 0 0 1 7.5 8Zm0 2.9v3.3m-1.6-1.6h3.3m7-.4h.01m2-1.6h.01',
  rankings: 'M4 20h16M5 20v-7h4v7m1 0V9h4v11m1 0V5h4v15',
  commands: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2.5 4 3 3-3 3m6 0h4',
  roles: 'M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6l-8-3Zm-3 9 2 2 4-4',
  boosters: 'm13 3-8 11h6l-1 7 9-11h-6l1-7Z',
  store: 'M5 10h14l-1 10H6L5 10Zm4 1V7a3 3 0 0 1 6 0v4',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  chevron: 'm7 10 5 5 5-5'
};
const commandGroups = [
  ["Lycantopia · Hombre Lobo", [
    ["/start", "Abrir una partida: Normal, Caos, Mighty, Foolish, Romantic, Cultist o Custom"],
    ["/lycantopia", "Consultar victorias, derrotas, MVP, racha y winrate. Con accion: entrar, salir o ver jugadores"],
    ["/go", "El anfitrión inicia la partida de este canal con al menos 5 jugadores"],
    ["/extend", "El anfitrión o un administrador amplía el tiempo de la sala de espera"],
    ["/cancel", "Cancelar la partida según los permisos configurados"],
    ["/guide", "Recibir la guía interactiva original por privado: reglas, roles, modos y controles"],
    ["/rolelist", "Consultar los roles disponibles y sus habilidades"],
    ["/vote", "Votar el linchamiento; también puedes usar los botones de la partida"],
    ["/unvote", "Retirar tu voto si las reglas de la partida lo permiten"],
    ["/instance", "Administradores: asignar o liberar un canal como instancia de juego"],
    ["/config set", "Administradores: configurar jugadores, duración de fases y reglas del canal"],
    ["/config ver", "Consultar la configuración de Lycantopia en este canal"],
    ["/kickout", "Expulsar de la partida según los permisos del juego"],
  ]],
  ["Perfil y cuenta", [
    ["/perfil", "Ver el perfil público de un miembro"],
    ["/tipo-perfil", "Elegir si tu perfil es CG, Little, ambos o según tus roles"],
    ["/descripcion", "Cambiar tu descripción pública; sin texto la elimina"],
    ["/gifprofile", "Añadir, ver o quitar la imagen personal de tus perfiles"],
    ["/embedcolor", "Elegir el color de tus perfiles con un código hexadecimal"],
    ["/baby", "Ver personas de confianza, roles e historial de cambios de un miembro"],
    ["/cuidador", "Ver el perfil CG, personas que confían en ti y cambios realizados"],
    ["/memoria", "Consultar, añadir o borrar los recuerdos de Cami sobre ti"],
    ["/borrar-perfil", "Eliminar tus preferencias y registros personales"],
  ]],
  ["Consentimiento y privacidad", [
    ["/consentimiento", "Abrir tu panel privado de consentimiento con botones"],
    ["/confianza", "Elegir personas de confianza que no necesitan pedirte confirmación"],
    ["/prohibir", "Impedir que una persona realice acciones contigo; solo tú gestionas tu lista"],
  ]],
  ["Cariños", [
    ["/mimos", "Mimos con imagen; sin persona, Cami te cuida a ti"],
    ["/abrazar", "Abrazos con imagen; sin persona, Cami te cuida a ti"],
    ["/cargar", "Cargar con imagen; sin persona, Cami te cuida a ti"],
    ["/arropar", "Arropar con imagen; sin persona, Cami te cuida a ti"],
    ["/tickle", "Cosquillas con imagen; sin persona, Cami te cuida a ti"],
    ["/biberon", "Biberón con imagen; sin persona, Cami te cuida a ti"],
    ["/morder", "Dar un mordisquito a otra persona con su consentimiento"],
    ["/besar", "Dar un beso en la frente, mejilla o boca con su consentimiento"],
  ]],
  ["Pañal y cuidados", [
    ["/diaper", "Usar tu pañal: Seco → Mojado → Sucio, cada 10 minutos"],
    ["/nappy", "Revisar pañal con imagen; sin persona, Cami te cuida a ti"],
    ["/change", "Cambios de pañal con imagen; sin persona, Cami te cuida a ti"],
    ["/cambiador", "Consultar quién necesita un cambio de pañal en este momento"],
    ["/pottychart", "Consultar tu calendario semanal de usos y accidentes"],
    ["/borrar-cambios", "Borrar tus historiales y contadores de cambios de pañal"],
  ]],
  ["Juego y bienestar", [
    ["/jugar", "Jugar a solas, con otro Little o con un cuidador"],
    ["/medidor", "Consultar tu medidor de juego y el canal de sus avisos"],
    ["/llorar", "Llorar con una frase y un GIF; solo Little y Switch"],
    ["/berrinche", "Hacer un pequeño berrinche con una frase y un GIF"],
    ["/agua", "Registrar que tomaste agua; una vez cada 30 minutos"],
    ["/recordatorio", "Recordarte tomar agua en este canal; 0 desactiva los avisos"],
    ["/dulces", "Comer un dulce con una frase y un GIF"],
    ["/pacifier", "Ponerte un chupete de color o quitártelo"],
    ["/chupardedo", "Chuparte el dedo con una frase y un GIF"],
  ]],
  ["Botones, tienda e inventario", [
    ["/saldo", "Consultar las monedas de un miembro"],
    ["/work", "Trabajar en el Atelier; cada minuto"],
    ["/dar", "Dar botones de tu saldo a otro miembro"],
    ["/tienda", "Abrir la tienda del Atelier"],
    ["/compras", "Consultar tus recibos y compras pendientes"],
    ["/reliquias", "Consultar la galería y los certificados de propiedad de un miembro"],
    ["/coleccion", "Mostrar los coleccionables de un miembro"],
    ["/equipar", "Equipar un chupete, pañal o placa de tu colección"],
    ["/desequipar", "Quitar un objeto equipado sin perderlo"],
    ["/regalar", "Regalar un cosmético de tu inventario a otro miembro"],
    ["/mi-canal", "Gestionar tu canal comprado"],
  ]],
  ["Minijuegos", [
    ["/excursion", "Subir al autobús del Bosque de los Botones y buscar un tesoro"],
    ["/blackjack", "Llegar a 21 frente al crupier"],
    ["/ruleta", "Apostar a rojo, negro, verde o un número de 0 a 36"],
    ["/moneda", "Apostar a cara o cruz"],
    ["/dados", "Apostar a un resultado del dado"],
    ["/tragaperras", "Probar tres rodillos"],
  ]],
  ["Rankings y comunidad", [
    ["/tops", "Abrir las clasificaciones con un selector de categorías"],
    ["/nivel", "Consulta tu nivel y progreso de XP o el de otro miembro"],
    ["/leaderboard", "Clasificación de niveles por XP total"],
    ["/top-monedas", "Clasificación de monedas, diez miembros por página"],
    ["/booster", "Crear o editar tus roles personales de Booster"],
    ["/ayuda", "Conocer los comandos de Cami"],
  ]],
];

function make(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
function headerIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('header-icon', 'header-icon-' + name);
  const drawing = document.createElementNS(svg.namespaceURI, 'path');
  drawing.setAttribute('d', iconPaths[name]);
  svg.append(drawing);
  return svg;
}
function link(href, label, className) {
  const anchor = make('a', label, className);
  anchor.href = href;
  return anchor;
}
function roleLabel(name) {
  const trimmed = name.replace(/^[^\p{L}]*?[.．]\s*|[.．・·•‧∙⋅\s]+$/gu, '');
  const label = trimmed.split(/[・·•‧∙⋅]/u).at(-1) ?? '';
  return label.replace(/^[\p{P}\p{S}\p{Cf}\s]+|[\p{S}\p{Cf}\s]+$/gu, '');
}
function displayRoleLabel(label) {
  return label.replace(/^ping\s*:\s*(?=\S)/i, '');
}
const roleCategories = [
  ['Administración', /^(plushmaker|atelier manager|plush guardian|admin(?:istraci[oó]n|istrador[ae]?)?|staff|moderaci[oó]n|moderador[ae]?)$/i],
  ['Rangos', /^(golden teddy|dreamy plush|velvet bear|fluffy friend|sweet teddy|honey plush|cotton bear|little teddy|rango: .+)$/i],
  ['Títulos', /^(?:travies[oa@]|berrinchud[oa@]|t[ií]mid[oa@]|despistad[oa@]|consentid[oa@]|juguet[oó@]n(?:a)?|dormil[oó@]n(?:a)?|soñad[o@]r(?:a)?|ca[oó]tic[oa@]|pañalos[oa@]|risueñ[oa@]|coleccionista|artista|dibujante|pelucher[oa@]|gamer|lector(?:a)?|mel[oó]man[oa@]|escritor(?:a)?|fot[oó]graf[oa@]|artesan[oa@]|reposter[oa@]|cariños[oa@]?|mimos[oa@]|protector(?:a)?|paciente|consentidor(?:a)?|sobreprotector(?:a)?|firme|estrict[oa@]|indulgente|atent[oa@]|c[oó]mplice|t[ií]tulo: .+)$/i],
  ['Título Booster'],
  ['Boosters', /^atelier booster$/i],
  ['Edad', /^(?:edad: .+|(?:\d+\s*[-–—]\s*)?\d+\+?\s*años|\d+\+)$/i],
  ['País', /^(?:pa[ií]s: .+)$/i],
  ['Género', /^(?:g[eé]nero: .+|hombre|mujer|no binari[oaex]|ag[eé]nero|big[eé]nero|g[eé]nero fluido|trans(?:g[eé]nero)?|cis(?:g[eé]nero)?|masculino|femenino)$/i],
  ['Pronombres', /^(?:pronombres?: .+|(?:él|ella|elle|he|she|they|it)\s*[/|]\s*.+|cualquier pronombre)$/i],
  ['Roles de comunidad', /^(?:daddy|mommy|cg|little|middle|baby|bratt?|dl|ab|switch|cuidador[ae]?|rol: .+)$/i],
  ['Orientación sexual', /^(?:orientaci[oó]n(?: sexual)?: .+|hetero(?:sexual)?|demisexual|asexual|arrom[aá]ntic[oa]|bisexual|pansexual|homosexual|gay|lesbiana|queer|grisexual|abrosexual|preg[uú]ntarme)$/i],
  ['Estado de DM', /^(?:dm(?:s)?(?:\s|:)|(?:mensajes? privados?)\b)/i],
  ['Roles de ping', /^(?:ping\s*:|revivir chat$|minecraft$|roblox$|look at me!?$)/i],
  ['Otros roles']
];

const regionNames = new Intl.DisplayNames('es', { type: 'region', fallback: 'none' });
const searchKey = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const countryNames = new Set();
for (const first of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  for (const second of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const name = regionNames.of(first + second);
    if (name) countryNames.add(searchKey(name));
  }
}

function roleCategory(label) {
  return roleCategories.find(([title, pattern]) =>
    pattern?.test(label) || (title === 'País' && countryNames.has(searchKey(label))))?.[0] ?? 'Otros roles';
}

const staffRole = /^(plushmaker|atelier manager|plush guardian)$/i;

const decorativeColorRoles = new Set([
  'rose cloud', 'cotton candy', 'soft pink', 'dusty rose', 'sakura', 'strawberry',
  'lavender', 'lilac dream', 'soft violet', 'mauve', 'periwinkle', 'sky blue',
  'baby blue', 'misty blue', 'blue lavender', 'mint cream', 'matcha', 'sage green',
  'pistachio', 'aqua', 'vanilla', 'honey', 'peach', 'soft apricot', 'coral',
  'caramel', 'beige', 'milk coffee', 'pearl gray', 'cream white'
]);

function renderRoles(body, data, title = 'Mis roles de Discord') {
  const groups = new Map(roleCategories.map(([category]) => [category, []]));
  for (const role of data.roles ?? []) {
    const label = roleLabel(role.name);
    if (!label || /^tiny plush$/i.test(label)) continue;
    if (!role.kind && decorativeColorRoles.has(searchKey(label))) continue;
    const category = role.kind === 'booster_title' ? 'Título Booster' :
      role.kind === 'booster' ? 'Boosters' :
      data.level && label === roleLabel(data.level) ? 'Rangos' :
      role.administrator ? 'Administración' : roleCategory(label);
    groups.get(category).push(displayRoleLabel(label));
  }
  const panel = make('section', '', 'card role-panel');
  const heading = make('h2', title, 'role-panel-heading');
  heading.prepend(headerIcon('roles'));
  panel.append(heading);
  for (const [category, labels] of groups) {
    if (!labels.length) continue;
    const row = make('div', '', 'role-row');
    const list = make('ul', '', 'role-list');
    for (const label of labels) list.append(make('li', label));
    row.append(make('h3', category), list);
    panel.append(row);
  }
  if (!panel.querySelector('.role-row')) {
    panel.append(make('p', data.rolesUnavailable ? 'No se pudieron cargar los roles.' : 'No tienes roles para mostrar.', 'role-panel-message'));
  }
  body.append(panel);
}

function renderCommands(body) {
  const controls = make('div', '', 'card command-controls');
  const filter = make('select');
  filter.id = 'command-category';
  const label = make('label', 'Categoría de comandos');
  label.htmlFor = filter.id;
  filter.append(new Option('Todas las categorías', ''));
  const search = make('input');
  search.type = 'search';
  search.id = 'command-search';
  search.placeholder = 'Ej. abrazar o botones';
  const searchLabel = make('label', 'Buscar comandos');
  searchLabel.htmlFor = search.id;
  const searchField = make('div', '', 'command-search-field');
  searchField.append(searchLabel, search);
  const categoryField = make('div');
  categoryField.append(label, filter);
  controls.append(searchField, categoryField);
  const directory = make('div', '', 'command-directory');
  for (const [category, commands] of commandGroups) {
    filter.append(new Option(category, category));
    const panel = make('section', '', 'card');
    panel.dataset.category = category;
    const list = make('ul', '', 'command-list');
    for (const [command, info] of commands) {
      const item = make('li');
      item.append(make('code', command), make('span', info));
      list.append(item);
    }
    panel.append(make('h2', category), list);
    directory.append(panel);
  }
  const status = make('p', '', 'command-search-status');
  status.setAttribute('role', 'status');
  status.hidden = true;
  function updateResults() {
    const query = searchKey(search.value.trim()).replace(/^\//, '');
    const terms = query ? query.split(/\s+/) : [];
    let matches = 0;
    for (const panel of directory.children) {
      const inCategory = !filter.value || panel.dataset.category === filter.value;
      let hasMatches = false;
      for (const item of panel.querySelectorAll('li')) {
        const text = searchKey(Array.from(item.children, child => child.textContent).join(' '));
        item.hidden = !inCategory || !terms.every(term => text.includes(term));
        if (!item.hidden) {
          hasMatches = true;
          matches += 1;
        }
      }
      panel.hidden = !hasMatches;
    }
    status.hidden = !query;
    status.textContent = matches === 0 ? 'No hay comandos que coincidan con tu búsqueda.' :
      matches === 1 ? '1 comando encontrado' : `${matches} comandos encontrados`;
  }
  search.addEventListener('input', updateResults);
  filter.addEventListener('change', updateResults);
  body.append(controls, status, directory);
}

function loginLink(className = 'primary') {
  return link('/auth/discord?volver=' + encodeURIComponent(path + location.search), 'Entrar con Discord', className);
}

function retryButton(action = () => location.reload()) {
  const button = make('button', 'Reintentar', 'secondary');
  button.type = 'button';
  button.onclick = action;
  return button;
}

async function api(endpoint, init) {
  const read = !init?.method || init.method === 'GET';
  const attempts = read ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    let response;
    let data;
    try {
      response = await fetch(endpoint, read ? { ...init, signal: init?.signal ?? AbortSignal.timeout(19000) } : init);
      data = await response.json();
      if (response.ok) return data;
    } catch {
      // Network errors and non-JSON gateway responses are handled below.
    }
    const status = response?.status;
    const temporary = data?.retryable !== false &&
      (!status || status === 408 || status === 429 || status >= 500 || (response.ok && data === undefined));
    const retryAfter = response?.headers.get('Retry-After');
    const wait = retryAfter && /^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 :
      retryAfter ? Math.max(0, Date.parse(retryAfter) - Date.now()) : 0;
    if (temporary && attempt + 1 < attempts && !(wait > 5000)) {
      await new Promise(resolve => setTimeout(resolve, Math.max(wait || 0, 550 * (2 ** attempt))));
      continue;
    }
    const error = new Error(data?.error || (temporary ? 'No pudimos cargar los datos en este momento.' : 'No pudimos completar la solicitud.'));
    error.temporary = temporary;
    throw error;
  }
}

function mountShell() {
  const header = find('site-header');
  if (!header) return null;
  const brand = link('/', '', 'brand');
  brand.setAttribute('aria-label', 'Atelier de Peluches, inicio');
  const mark = make('img', '', 'site-mark');
  mark.src = '/atelier/dona-algodon.png';
  mark.alt = '';
  mark.width = 34;
  mark.height = 34;
  brand.append(mark, make('span', 'Atelier de Peluches'));
  const actions = make('div', '', 'site-actions');
  const nav = make('nav', '', 'site-nav');
  nav.setAttribute('aria-label', 'Secciones del Atelier');
  for (const [href, label, icon] of sections) {
    const anchor = link(href, '');
    anchor.append(headerIcon(icon), label);
    if (path === href || (href === '/perfil' && path.startsWith('/perfil/'))) anchor.setAttribute('aria-current', 'page');
    nav.append(anchor);
  }
  const roblox = link('https://www.roblox.com/es/games/118284977239117/Atelier-de-Peluches', 'Roblox', 'roblox-link');
  roblox.target = '_blank';
  roblox.rel = 'noopener noreferrer';
  roblox.setAttribute('aria-label', 'Roblox, jugar Atelier de Peluches (se abre en otra pestaña)');
  header.append(brand, nav, roblox, actions);
  return actions;
}

function notificationMenu() {
  const menu = make('details', '', 'account-menu notification-menu');
  const summary = make('summary', '', 'secondary');
  summary.setAttribute('aria-label', 'Notificaciones');
  const badge = make('span', '', 'notification-count');
  badge.hidden = true;
  summary.append(headerIcon('bell'), badge);
  const panel = make('section', '', 'menu-links notification-panel');
  panel.setAttribute('aria-label', 'Notificaciones');
  const read = make('button', 'Marcar como leídas');
  read.type = 'button';
  const list = make('div', '', 'notification-list');
  const status = make('p');
  status.setAttribute('role', 'status');
  panel.append(make('h2', 'Notificaciones'), read, status, list);
  menu.append(summary, panel);
  let entries = [];
  let refreshing = false;
  let marking = false;
  let refreshAgain = false;
  let readRevision = 0;
  const setEntries = notifications => {
    entries = notifications.filter(entry => entry.kind === 'gift' || entry.kind === 'money');
    const unread = entries.filter(entry => !entry.read).length;
    badge.textContent = unread;
    badge.hidden = !unread;
    summary.setAttribute('aria-label', unread ? 'Notificaciones (' + unread + ' sin leer)' : 'Notificaciones');
    read.disabled = marking || !unread;
    if (!menu.open) return;
    list.replaceChildren();
    if (!entries.length) list.append(make('p', 'Aún no tienes notificaciones.'));
    for (const entry of entries) {
      const item = make('article', '', entry.read ? 'notification' : 'notification unread');
      const person = link('/perfil/' + entry.sender, entry.name || 'Un miembro del Atelier');
      const text = {
        gift: ' te regaló ' + entry.item + '.',
        money: ' te envió ' + buttonPrice(entry.amount) + '.'
      }[entry.kind];
      const line = make('p');
      line.append(person, document.createTextNode(text));
      const content = make('div', '', 'notification-content');
      content.append(line);
      item.append(content);
      list.append(item);
    }
  };
  async function refresh() {
    if (refreshing || marking) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    const revision = readRevision;
    try {
      const result = await api('/api/cami/notificaciones');
      if (revision !== readRevision) return;
      status.textContent = '';
      setEntries(result.notifications);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      refreshing = false;
      resumeRefresh();
    }
  }
  function resumeRefresh() {
    if (!refreshAgain || refreshing || marking) return;
    refreshAgain = false;
    refresh();
  }
  async function markRead(unread) {
    if (marking || !unread.length) return;
    marking = read.disabled = true;
    readRevision++;
    try {
      const result = await api('/api/cami/notificaciones', { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: unread.map(entry => entry.id) }) });
      status.textContent = '';
      setEntries(result.notifications);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      marking = false;
      read.disabled = !entries.some(entry => !entry.read);
      resumeRefresh();
    }
  }
  read.onclick = () => {
    if (refreshing) refreshAgain = true;
    markRead(entries.filter(entry => !entry.read));
  };
  document.addEventListener('atelier:notifications', refresh);
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    setEntries(entries);
    refresh();
  });
  document.addEventListener('click', event => { if (!event.composedPath().includes(menu)) menu.open = false; });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { menu.open = false; summary.focus(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden && !menu.open) refresh(); }, 45000);
  refresh();
  return menu;
}

function showMenu(actions, account) {
  if (!actions) return;
  if (!account.user) {
    if (account.problem === 'discord') actions.append(retryButton());
    else if (account.mode === 'discord') actions.append(loginLink('secondary'));
    return;
  }
  const balance = make('a', '', 'site-balance');
  balance.href = '/saldo';
  if (path === '/saldo') balance.setAttribute('aria-current', 'page');
  const coin = make('img', '', 'balance-icon');
  coin.src = '/atelier/saldo/botones.png';
  coin.alt = '';
  coin.width = 21;
  coin.height = 21;
  const balanceText = make('span', 'Cargando saldo…', 'balance-value');
  balanceText.setAttribute('role', 'status');
  balance.append(coin, balanceText);
  const menu = make('details', '', 'account-menu');
  const summary = make('summary', '', 'secondary');
  summary.setAttribute('aria-label', 'Menú de ' + account.user.name);
  if (account.user.avatar) {
    const image = make('img');
    image.src = account.user.avatar;
    image.alt = '';
    image.width = 24;
    image.height = 24;
    summary.append(image);
  } else {
    summary.append(make('span', account.user.name.slice(0, 1).toLocaleUpperCase(), 'account-initial'));
  }
  summary.append(make('span', account.user.name, 'account-name'), headerIcon('chevron'));
  const items = make('div', '', 'menu-links');
  const logout = make('form');
  logout.method = 'post';
  logout.action = '/auth/logout';
  logout.addEventListener('submit', () => {
    const prefix = 'atelier:discord:' + account.user.id + ':';
    for (const name of ['localStorage','sessionStorage']) {
      try {
        const storage = window[name];
        for (const key of Object.keys(storage)) {
          if (key.startsWith(prefix+'room:') || key===prefix+'lastRoom') storage.removeItem(key);
        }
      } catch {}
    }
  });
  logout.append(make('button', 'Cerrar sesión'));
  items.append(link('/perfil/' + account.user.id, 'Ver mi perfil público'), link('/cuenta', 'Cuenta'),
    link('/ajustes', 'Ajustes'), logout);
  menu.append(summary, items);
  document.addEventListener('click', event => { if (!menu.contains(event.target)) menu.open = false; });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { menu.open = false; summary.focus(); }
  });
  actions.append(balance, notificationMenu(), menu);
  let saldoFailed = false;
  async function loadBalance() {
    saldoFailed = false;
    balanceText.textContent = 'Cargando saldo…';
    try {
      const { balance: value, canManageLevels } = await api('/api/cami/saldo');
      if (!Number.isSafeInteger(value)) throw new Error('Saldo inválido');
      const existing = items.querySelector('[href="/niveles"]');
      if (canManageLevels === true && !existing) items.insertBefore(link('/niveles', 'Niveles'), logout);
      if (canManageLevels !== true) existing?.remove();
      const tools = items.querySelector('[href="/plushmaker"]');
      if (canManageLevels === true && !tools) items.insertBefore(link('/plushmaker', 'Herramientas Plushmaker'), logout);
      if (canManageLevels !== true) tools?.remove();
      balanceText.textContent = money.format(value) + ' botones';
      balance.title = balanceText.textContent;
    } catch (error) {
      saldoFailed = error.temporary === true;
      balanceText.textContent = saldoFailed ? 'Reintentar saldo' : 'Saldo no disponible';
      balance.title = error.message;
    }
  }
  balance.addEventListener('click', event => {
    if (!saldoFailed) return;
    event.preventDefault();
    loadBalance();
  });
  window.addEventListener('online', () => { if (saldoFailed) loadBalance(); });
  loadBalance();
}

function statList(stats) {
  const list = make('ul', '', 'stat-list');
  for (const stat of stats) {
    const item = make('li');
    item.append(make('span', stat.label), make('strong', money.format(stat.value)));
    list.append(item);
  }
  return list;
}

function profileLevel(data) {
  const panel = make('div', '', 'profile-level-progress');
  const bar = make('progress');
  bar.max = data.required;
  bar.value = data.current;
  bar.setAttribute('aria-label', 'Progreso al próximo nivel');
  panel.append(make('strong', 'Nivel ' + money.format(data.level)), bar,
    make('small', money.format(data.current) + ' / ' + money.format(data.required) + ' XP · ' + money.format(data.xp) + ' XP total'));
  return panel;
}

function profileView(profile, publicPage = false) {
  const card = make('article', '', 'card profile-overview');
  const content = make('div');
  const identity = make('div', '', 'profile-identity');
  if (profile.avatar) {
    const avatar = make('img');
    avatar.src = profile.avatar;
    avatar.alt = '';
    avatar.width = avatar.height = 120;
    identity.append(avatar);
  }
  const name = make('div', '', 'profile-name');
  const nameHeading = make(publicPage ? 'h1' : 'h2', profile.name);
  if (publicPage) nameHeading.id = 'public-profile-name';
  name.append(nameHeading);
  const { level, booster, roles = [], roleDetails } = profile.community ?? {};
  const roleNames = (roleDetails ?? roles.map(name => ({ name })))
    .filter(role => !role.kind).map(role => roleLabel(role.name));
  const staff = [...new Set(roleNames.filter(label => staffRole.test(label)))];
  const dm = roleNames.find(label => /^dm\s+(?:abiert[oa]|preguntar|cerrad[oa])$/i.test(label));
  const icons = profile.decor?.badges ?? [];
  const mobileIcons = profile.decor?.mobile?.badges;
  if (level || dm || booster || staff.length || icons.length || mobileIcons?.length) {
    const badges = make('div', '', 'profile-badges');
    if (level) badges.append(make('span', roleLabel(level), 'profile-badge'));
    if (dm) badges.append(make('span', dm.replace(/^dm/i, 'MD'), 'profile-badge profile-dm-badge'));
    for (const label of staff) badges.append(make('span', label, 'profile-badge profile-staff-badge'));
    if (booster) badges.append(make('span', 'Booster', 'profile-badge profile-booster-badge'));
    if (icons.length) {
      const equipped = decorationIcons(icons);
      if (mobileIcons) equipped.classList.add('decoration-desktop');
      badges.append(equipped);
    }
    if (mobileIcons?.length) {
      const equipped = decorationIcons(mobileIcons);
      equipped.classList.add('decoration-mobile');
      badges.append(equipped);
    }
    name.append(badges);
  }
  identity.append(name);
  content.append(identity);
  if (profile.levelProgress) content.append(profileLevel(profile.levelProgress));
  if (profile.relics?.length) {
    const shelf = make('div', '', 'profile-badges');
    shelf.append(make('strong', '✧ Reliquias · ' + profile.relics.length + '/12'), decorationIcons(profile.relics));
    content.append(shelf);
  }
  if (profile.description) content.append(make('p', profile.description.replace(/@\u200b/g, '@'), 'profile-description'));
  card.append(content);
  if (profile.image) {
    const image = make('img', '', 'profile-artwork');
    image.src = profile.image;
    image.alt = 'Imagen de perfil de ' + profile.name;
    image.referrerPolicy = 'no-referrer';
    card.append(image);
  }
  return card;
}

function renderProfileCommunity(body, community) {
  if (!community) return;
  renderRoles(body, { roles: community.roleDetails ?? [...new Set(community.roles)].map(name => ({ name })), level: community.level }, 'Roles de Discord');

  const relationships = make('div', '', 'profile-relationships');
  for (const [title, people, empty] of [
    ['Personas de confianza', community.trusted, 'Todavía no hay personas de confianza.'],
    ['Personas que le confían cuidado', community.trustsProfile, 'Todavía nadie ha añadido este perfil a su lista de confianza.']
  ]) {
    if (!people) continue;
    const panel = make('section', '', 'card profile-community');
    panel.append(make('h2', title));
    const list = make('ul', '', 'profile-people');
    for (const person of people) {
      const item = make('li');
      const destination = link('/perfil/' + person.id, person.name);
      const avatar = make('img');
      avatar.src = person.avatar;
      avatar.alt = '';
      avatar.width = avatar.height = 34;
      avatar.loading = 'lazy';
      destination.prepend(avatar);
      item.append(destination);
      list.append(item);
    }
    panel.append(people.length ? list : make('p', empty));
    relationships.append(panel);
  }
  for (const [title, events] of [
    ['Personas que cuidó', community.recentCareGiven],
    ['Personas que le cuidaron', community.recentCare]
  ]) {
    if (!events) continue;
    const panel = make('section', '', 'card profile-community');
    panel.append(make('h2', title));
    const list = make('ol', '', 'profile-care-history');
    const labels = { nappy: 'Revisión de pañal', change: 'Cambio de pañal', jugar: 'Juego con cuidador' };
    const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
    for (const event of events) {
      const item = make('li');
      const person = event.person ? link('/perfil/' + event.person.id, event.person.name) :
        make('span', event.byCami ? 'Cami' : 'Miembro no disponible');
      const timestamp = new Date(event.at * 1000);
      const date = make('time', dateFormat.format(timestamp));
      date.dateTime = timestamp.toISOString();
      item.append(person, make('span', labels[event.action]), date);
      list.append(item);
    }
    panel.append(list.childElementCount ? list : make('p', 'Todavía no hay cuidados fechados para mostrar.'));
    if (community.restrictedCareVisible === false) {
      panel.append(make('p', 'Los registros de pañal requieren acceso al canal de cuidados en Discord.'));
    }
    relationships.append(panel);
  }
  if (relationships.childElementCount) body.append(relationships);
}

function field(label, element) {
  const wrapper = make('label', label);
  wrapper.append(element);
  return wrapper;
}

// Resolve old inventory and active Bingo prize snapshots to the current badge artwork.
function badgeImage(item) {
  if (!item) return null;
  const current = {"atelier-087": "1584729162739097700", "atelier-088": "1584729170594758766", "atelier-089": "1584729178844962888", "atelier-090": "1584729181197963434", "atelier-091": "1584729174776741918", "atelier-092": "1584729168107536494", "atelier-100": "1584729172708818945", "atelier-101": "1584729176534159441", "atelier-102": "1584729183727394960", "atelier-103": "1584729164915675156"};
  const legacy = {"1577539689768943726": "1584729162739097700", "1577539846463950919": "1584729170594758766", "1577539918240944198": "1584729178844962888", "1577539919625199656": "1584729181197963434", "1577539877182898216": "1584729174776741918", "1577539666608001034": "1584729168107536494"};
  const previous = String(item.image || '').match(/\/emojis\/(\d+)/)?.[1];
  const id = current[item.id] || legacy[previous];
  return id ? 'https://cdn.discordapp.com/emojis/' + id + '.png?size=128' : item.image;
}

function decorationArt(item) {
  if (!badgeImage(item)) {
    const symbol = make('span', item.symbol || '✦', 'decoration-art');
    symbol.setAttribute('role', 'img');
    symbol.setAttribute('aria-label', item.name);
    symbol.title = item.name;
    return symbol;
  }
  const image = make('img', '', 'decoration-art');
  image.src = badgeImage(item);
  image.alt = image.title = item.name;
  image.draggable = false;
  return image;
}

function decorationIcons(items) {
  const icons = make('span', '', 'profile-equipped-icons');
  for (const item of items) icons.append(decorationArt(item));
  return icons;
}

function positionDecoration(sticker, { x, y, size = 100 }) {
  sticker.style.setProperty('--plush-scale', size / 100);
  sticker.style.left = x + '%';
  sticker.style.top = y + '%';
  sticker.style.transform = 'translate(' + -x + '%, ' + -y + '%)';
}

function profileCanvas(profile, publicPage = false, editor) {
  const canvas = make('div', '', 'profile-canvas');
  const { plushes = [], mobile } = profile.decor ?? {};
  canvas.append(profileView(profile, publicPage));
  renderProfileCommunity(canvas, profile.community);
  if (profile.stats.length) {
    const stats = make('section', '', 'card');
    stats.append(make('h2', publicPage || editor ? 'Estadísticas' : 'Mis estadísticas privadas'), statList(profile.stats));
    canvas.append(stats);
  }
  if (plushes.length) canvas.append(plushLayer(plushes, mobile ? 'decoration-desktop' : '', editor));
  if (mobile?.plushes?.length) canvas.append(plushLayer(mobile.plushes, 'decoration-mobile'));
  return canvas;
}

function plushLayer(plushes, variant, editor) {
  const layer = make('div', '', 'profile-decoration-layer ' + variant);
  for (const [index, item] of plushes.entries()) {
    const sticker = make('span', '', 'profile-plush');
    sticker.append(decorationArt(item));
    positionDecoration(sticker, item);
    layer.append(sticker);
    const placement = editor?.placements[index];
    if (!placement) continue;
    sticker.classList.add('profile-plush-editable');
    const resize = make('input');
    resize.type = 'range';
    resize.min = 25;
    resize.max = 100;
    resize.value = placement.size ?? 100;
    resize.oninput = () => {
      placement.size = Number(resize.value);
      positionDecoration(sticker, placement);
    };
    const label = make('label', 'Tamaño de ' + item.name + ' (' + (index + 1) + ')');
    label.append(resize);
    editor.sizes.append(label);
    sticker.onpointerdown = event => {
      if (event.button !== 0) return;
      const bounds = layer.getBoundingClientRect();
      const offset = { x: event.clientX - bounds.left - bounds.width * placement.x / 100,
        y: event.clientY - bounds.top - bounds.height * placement.y / 100 };
      sticker.setPointerCapture(event.pointerId);
      sticker.onpointermove = move => {
        for (const [axis, coordinate, start, size] of [
          ['x', move.clientX, bounds.left, bounds.width], ['y', move.clientY, bounds.top, bounds.height]
        ]) {
          placement[axis] = Math.round(Math.max(0, Math.min(100, (coordinate - start - offset[axis]) / size * 100)));
        }
        positionDecoration(sticker, placement);
      };
    };
    sticker.onlostpointercapture = () => { sticker.onpointermove = null; };
  }
  return layer;
}

async function renderDecorationEditor(panel, profile) {
  panel.append(make('h2', 'Decorar perfil'));
  const status = make('p', '', 'decoration-status');
  status.setAttribute('role', 'status');
  const endpoint = '/api/cami/cuenta/decoracion';
  const platform = matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop';
  const platformName = platform === 'mobile' ? 'móvil' : 'PC';
  const deviceLayout = data => platform === 'mobile' && data.mobile ? { ...data.mobile, items: data.items } : data;
  let layout;
  try {
    layout = deviceLayout(await api(endpoint));
  } catch (error) {
    status.textContent = error.message;
    panel.append(status, retryButton());
    return;
  }
  const form = make('form', '', 'decoration-form');
  const fields = make('fieldset', '', 'decoration-fields');
  const preview = make('div');
  const save = make('button', 'Guardar decoración para ' + platformName, 'primary decoration-save');
  const saveBar = make('div', '', 'decoration-save-bar');
  const sizes = make('div', '', 'decoration-sizes');
  saveBar.append(save, status);
  const refresh = () => {
    const { items, badges, plushes } = layout;
    const byId = new Map(items.map(item => [item.id, item]));
    fields.replaceChildren(make('legend', 'Artículos de mi inventario'));
    if (!items.length) {
      fields.append(make('p', 'Todavía no tienes artículos para decorar el perfil.'), link('/tienda', 'Ir a la tienda'));
    }
    const accessories = items.filter(item => item.category !== 'peluche');
    if (accessories.length) {
      const choices = make('div', '', 'decoration-options');
      fields.append(make('h3', 'Iconos junto a los roles'), make('p', 'Puedes equipar hasta tres.'), choices);
      for (const item of accessories) {
        const input = make('input');
        input.type = 'checkbox';
        input.checked = badges.includes(item.id);
        input.disabled = !input.checked && badges.length >= 3;
        input.onchange = () => {
          layout.badges = input.checked ? [...badges, item.id] : badges.filter(id => id !== item.id);
          refresh();
          inputFocusTarget.querySelectorAll('input')[accessories.indexOf(item)]?.focus();
        };
        const label = make('label');
        label.append(input, decorationArt(item), make('span', item.name));
        choices.append(label);
      }
      inputFocusTarget = choices;
    }
    const available = items.filter(item => item.category === 'peluche');
    if (available.length) {
      const cards = make('div', '', 'decoration-options');
      fields.append(make('h3', 'Peluches'), cards);
      for (const item of available) {
        const equipped = plushes.filter(entry => entry.id === item.id).length;
        const card = make('div', '', 'decoration-item');
        const add = make('button', 'Equipar', 'secondary');
        add.type = 'button';
        add.disabled = equipped >= item.quantity;
        add.setAttribute('aria-label', 'Equipar ' + item.name);
        add.onclick = () => {
          plushes.push({ id: item.id, x: 15 + (plushes.length % 6) * 14, y: 10 });
          refresh();
        };
        const remove = make('button', 'Quitar', 'secondary');
        remove.type = 'button';
        remove.disabled = !equipped;
        remove.setAttribute('aria-label', 'Quitar ' + item.name);
        remove.onclick = () => {
          plushes.splice(plushes.findLastIndex(entry => entry.id === item.id), 1);
          refresh();
        };
        const actions = make('div', '', 'decoration-item-actions');
        actions.append(add, remove);
        card.append(decorationArt(item), make('strong', item.name),
          make('small', equipped + ' de ' + item.quantity + ' equipados'), actions);
        cards.append(card);
      }
    }
    const decor = { badges: badges.map(id => byId.get(id)),
      plushes: plushes.map(entry => ({ ...byId.get(entry.id), ...entry })) };
    preview.replaceChildren(make('h3', 'Vista previa del perfil'));
    if (plushes.length) preview.append(make('p', 'Arrastra cada peluche hasta donde quieras colocarlo.'));
    sizes.replaceChildren();
    sizes.hidden = !plushes.length;
    const stats = profile.stats.filter(stat => profile.publicStats?.includes(stat.id));
    preview.append(profileCanvas({ ...profile, decor, stats }, false, { placements: plushes, sizes }));
    save.disabled = !items.length;
  };
  let inputFocusTarget;
  form.append(saveBar, sizes, fields, preview);
  panel.append(make('p', 'Estás editando la decoración para ' + platformName + '. Cada formato se guarda por separado.'), form);
  refresh();
  form.onsubmit = async event => {
    event.preventDefault();
    fields.disabled = true;
    preview.inert = sizes.inert = true;
    save.disabled = true;
    status.textContent = 'Guardando…';
    try {
      const { badges, plushes } = layout;
      layout = deviceLayout(await api(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, badges, plushes }) }));
      refresh();
      status.textContent = 'Decoración guardada.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      fields.disabled = false;
      preview.inert = sizes.inert = false;
      save.disabled = !layout.items.length;
    }
  };
}

async function renderRoleEditor(panel) {
  const endpoint = '/api/cami/roles/editar';
  const status = make('p', 'Cargando roles…');
  status.setAttribute('role', 'status');
  const sections = make('div', '', 'role-edit-grid');
  panel.append(make('h2', 'Editar mis roles'), status, sections);

  function sectionForm(section) {
    let previous = section.roles.filter(role => role.selected).map(role => role.id);
    const form = make('form');
    const fields = make('fieldset');
    fields.append(make('legend', section.label));
    const choices = make('div', '', 'role-edit-choices');
    const notice = make('p');
    notice.setAttribute('role', 'status');
    const save = make('button', 'Guardar ' + section.label.toLocaleLowerCase('es'), 'primary');
    save.disabled = true;
    const options = section.multiple ? section.roles : [{ id: '', name: 'Sin selección' }, ...section.roles];
    const controls = options.map(role => {
      const control = make('input');
      control.name = 'role';
      control.type = section.multiple ? 'checkbox' : 'radio';
      control.value = role.id;
      choices.append(field(displayRoleLabel(roleLabel(role.name)), control));
      return control;
    });
    const selection = () => controls.filter(control => control.checked && control.value).map(control => control.value);
    function sync() {
      for (const control of controls) control.checked = control.value ? previous.includes(control.value) : !previous.length;
      save.disabled = true;
    }
    sync();
    form.onchange = () => {
      notice.textContent = '';
      const selected = selection();
      save.disabled = selected.length === previous.length && selected.every(role => previous.includes(role));
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const roles = selection();
      fields.disabled = true;
      notice.textContent = 'Guardando…';
      try {
        const response = await fetch(endpoint, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ section: section.id, roles, previous })
        });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 409 && result.section) {
            previous = result.section.roles.filter(role => role.selected).map(role => role.id);
            sync();
          } else {
            save.disabled = false;
          }
          notice.textContent = result.error || 'No se pudieron guardar los roles.';
          return;
        }
        previous = result.roles.filter(role => role.selected).map(role => role.id);
        sync();
        notice.textContent = 'Roles actualizados en Discord.';
      } catch {
        save.disabled = false;
        notice.textContent = 'No se pudo confirmar el guardado. Puedes volver a intentarlo.';
      } finally {
        fields.disabled = false;
      }
    };
    fields.append(choices, save, notice);
    form.append(fields);
    return form;
  }

  try {
    const data = await api(endpoint);
    status.textContent = data.sections.length ?
      'Elige tus roles y guarda cada sección para actualizar tu perfil de Discord.' :
      'Por ahora no hay roles disponibles para editar desde la web.';
    sections.append(...data.sections.map(sectionForm));
  } catch (error) {
    status.textContent = error.message;
  }
}

function profileEditor(profile) {
  const form = make('form', '', 'card edit-profile');
  form.append(make('h2', 'Editar perfil público'));
  const description = make('textarea');
  description.name = 'description';
  description.maxLength = 1000;
  description.rows = 4;
  description.value = (profile.description ?? '').replace(/@\u200b/g, '@');
  const action = make('select');
  action.name = 'imageAction';
  for (const [key, title] of [['keep','Conservar imagen'],['url','Usar enlace HTTPS'],['upload','Subir archivo'],['remove','Quitar imagen']]) {
    action.add(new Option(title, key));
  }
  const url = make('input');
  url.name = 'imageUrl';
  url.type = 'url';
  const upload = make('input');
  upload.name = 'image';
  upload.type = 'file';
  upload.accept = 'image/gif,image/png,image/jpeg,image/webp';
  const urlField = field('Enlace de la imagen', url);
  const uploadField = field('Archivo de imagen', upload);
  function updateImageFields() {
    urlField.hidden = url.disabled = action.value !== 'url';
    uploadField.hidden = upload.disabled = action.value !== 'upload';
    url.required = !url.disabled;
    upload.required = !upload.disabled;
  }
  action.onchange = updateImageFields;
  updateImageFields();
  const options = make('fieldset');
  options.append(make('legend', 'Estadísticas visibles en mi perfil'));
  for (const stat of profile.stats.filter(stat => stat.publishable)) {
    const check = make('input');
    check.type = 'checkbox';
    check.name = 'stat';
    check.value = stat.id;
    check.checked = profile.publicStats.includes(stat.id);
    const label = make('label');
    label.append(check, stat.label);
    options.append(label);
  }
  const submit = make('button', 'Guardar cambios', 'primary');
  const status = make('p');
  status.setAttribute('role', 'status');
  form.append(field('Descripción', description), field('Imagen de perfil', action), urlField, uploadField, options, submit, status);
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = 'Guardando…';
    try {
      await api('/api/cami/cuenta', { method: 'PUT', body: new FormData(form) });
      status.textContent = 'Cambios guardados en Cami.';
      action.value = 'keep';
      upload.value = '';
      updateImageFields();
    } catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  };
  return form;
}

function rankingGroup(id) {
  if (['diaper', 'change', 'nappy', 'changes_given'].includes(id)) return 'Usos de pañal';
  if (['abrazar', 'mimos', 'tickle', 'morder', 'besar_frente', 'besar_mejilla', 'besar_boca'].includes(id)) {
    return 'Cariños';
  }
  return 'Acciones';
}

function populateRankingCategories(select, categories) {
  const groups = new Map(['Acciones', 'Usos de pañal', 'Cariños'].map(label => {
    const group = make('optgroup');
    group.label = label;
    return [label, group];
  }));
  for (const { id, label } of categories) {
    if (id === 'botones' || id === 'niveles') select.append(new Option(label, id));
    else groups.get(rankingGroup(id)).append(new Option(label, id));
  }
  select.append(...[...groups.values()].filter(group => group.childElementCount));

}

function rankingEntry(row, rank, currency) {
  const item = make('li');
  item.dataset.rank = String(rank);
  const profile = link('/perfil/' + row.id, '', 'ranking-community-member');
  profile.setAttribute('aria-label', rank + '. ' + row.name);
  const avatar = make('span', Array.from(row.name.trim())[0]?.toLocaleUpperCase() ?? '', 'ranking-avatar');
  avatar.setAttribute('aria-hidden', 'true');
  if (row.avatar) {
    const image = make('img');
    image.src = row.avatar;
    image.alt = '';
    if (rank > 3) image.loading = 'lazy';
    image.onerror = () => image.remove();
    avatar.append(image);
  }
  const position = make('span', String(rank), 'ranking-position');
  position.setAttribute('aria-hidden', 'true');
  profile.append(position, avatar, make('span', row.name, 'ranking-name'));
  const score = make('strong', row.level === undefined ? money.format(row.value) :
    'Nivel ' + money.format(row.level) + ' · ' + money.format(row.value) + ' XP', 'ranking-score');
  if (row.level !== undefined) score.classList.add('ranking-level-score');
  if (currency) score.prepend(bankArt('botones', 'ranking-coin'));
  item.append(profile, score);
  return item;
}

function fetchRanking(category, page) {
  const query = new URLSearchParams({ pagina: page, categoria: category });
  return api('/api/cami/rankings?' + query);
}

async function rankings(body, initialRanking) {
  const card = make('section', '', 'card rankings-panel');
  const select = make('select');
  select.setAttribute('aria-label', 'Categoría de ranking');
  const previous = make('button', 'Anterior', 'secondary');
  const next = make('button', 'Siguiente', 'secondary');
  const indicator = make('span');
  const pager = make('div', '', 'panel-controls ranking-pager');
  const status = make('p');
  status.setAttribute('role', 'status');
  const podium = make('ol', '', 'ranking-podium');
  podium.setAttribute('aria-label', 'Primeros puestos');
  const list = make('ol', '', 'ranking-list');
  const category = field('Categoría', select);
  category.className = 'ranking-category';
  pager.append(previous, indicator, next);
  pager.hidden = true;
  const retry = retryButton(() => load());
  retry.hidden = true;
  card.append(category, status, retry, podium, list, pager);
  body.append(card);
  let page = 1;
  const recentPages = new Map();
  async function load() {
    const chosen = select.value || 'botones';
    const key = chosen + ':' + page;
    select.disabled = previous.disabled = next.disabled = true;
    podium.replaceChildren();
    list.replaceChildren();
    retry.hidden = true;
    status.textContent = 'Cargando…';
    try {
      let data;
      const cached = recentPages.get(key);
      if (initialRanking) {
        const result = await initialRanking;
        initialRanking = null;
        if (result.error) throw result.error;
        data = result.data;
      } else {
        data = cached?.expires > Date.now() ? cached.data : await fetchRanking(chosen, page);
      }
      if ((chosen === 'botones' || chosen === 'niveles') && data !== cached?.data) {
        if (recentPages.size >= 20) recentPages.delete(recentPages.keys().next().value);
        recentPages.set(key, { data, expires: Date.now() + 20_000 });
      }
      if (!select.options.length) populateRankingCategories(select, data.categories);
      const baseRank = (page - 1) * 10;
      const podiumSize = page === 1 ? Math.min(3, data.rows.length) : 0;
      for (const [index, row] of data.rows.entries()) {
        (index < podiumSize ? podium : list).append(rankingEntry(row, baseRank + index + 1, chosen === 'botones'));
      }
      list.start = baseRank + podiumSize + 1;
      indicator.textContent = 'Página ' + page;
      status.textContent = data.rows.length ? '' : 'Todavía no hay registros en esta categoría.';
      pager.hidden = page === 1 && !data.more;
      previous.disabled = page <= 1;
      next.disabled = !data.more;
    } catch (error) {
      status.textContent = error.message;
      retry.hidden = !error.temporary;
      previous.disabled = page <= 1;
    } finally { select.disabled = false; }
  }
  select.onchange = () => { page = 1; load(); };
  previous.onclick = () => { page--; load(); };
  next.onclick = () => { page++; load(); };
  await load();
}

const bankAssets = '/atelier/saldo/';
const bankGames = {
  blackjack: ['Blackjack', 'blackjack'], dados: ['Dados', 'dice'],
  moneda: ['Cara o cruz', 'coin'], ruleta: ['Ruleta', 'roulette'], tragaperras: ['Tragaperras', 'slots']
};

function bankArt(name, className) {
  const image = make('img', '', className);
  image.src = bankAssets + name + '.png';
  image.alt = '';
  return image;
}

function updateHeaderBalance(value) {
  const header = document.querySelector('.balance-value');
  if (header && Number.isSafeInteger(value)) {
    header.textContent = buttonPrice(value);
    header.closest('.site-balance').title = header.textContent;
  }
}

function giftDialog(item, balance, onSent) {
  const dialog = make('dialog', '', 'shop-checkout gift-dialog');
  const title = make('h2', item ? 'Regalar ' + item.name : 'Regalar botones');
  title.id = 'gift-dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const form = make('form');
  const fields = make('fieldset');
  const query = make('input');
  query.type = 'search';
  query.maxLength = 100;
  query.minLength = 2;
  query.placeholder = 'Nombre o ID de Discord';
  const search = make('button', 'Buscar', 'secondary');
  search.type = 'button';
  const recipient = make('select');
  const searchStatus = make('p');
  searchStatus.setAttribute('role', 'status');
  const amount = make('input');
  amount.type = 'number';
  amount.min = 1;
  amount.max = Math.min(balance ?? 0, 1_000_000_000);
  amount.step = 1;
  amount.required = !item;
  const status = make('p');
  status.setAttribute('role', 'status');
  const send = make('button', 'Confirmar regalo', 'primary');
  const close = make('button', 'Cancelar', 'secondary');
  close.type = 'button';
  close.onclick = () => dialog.close();
  const actions = make('div', '', 'panel-controls');
  actions.append(send, close);
  fields.append(field('Buscar miembro del servidor', query), search, searchStatus, field('Destinatario', recipient));
  if (!item) fields.append(field('Cantidad de botones', amount));
  form.append(fields, actions, status);
  dialog.append(title, form);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.oncancel = event => { if (close.disabled) event.preventDefault(); };

  function resetRecipients() {
    recipient.replaceChildren(new Option('Selecciona un miembro', ''));
    recipient.disabled = send.disabled = true;
  }
  resetRecipients();
  recipient.onchange = () => { send.disabled = !recipient.value; };
  query.oninput = () => {
    resetRecipients();
    searchStatus.textContent = '';
  };
  query.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      search.click();
    }
  });
  search.onclick = async () => {
    const term = query.value.trim();
    resetRecipients();
    if (term.length < 2) {
      searchStatus.textContent = 'Escribe al menos dos caracteres.';
      return;
    }
    search.disabled = true;
    searchStatus.textContent = 'Buscando…';
    try {
      const { members } = await api('/api/cami/miembros?q=' + encodeURIComponent(term));
      if (term !== query.value.trim()) return;
      for (const member of members) recipient.add(new Option(member.name + ' (@' + member.username + ')', member.id));
      recipient.disabled = !members.length;
      searchStatus.textContent = members.length ? 'Elige un destinatario.' : 'No encontramos miembros con ese nombre o ID.';
    } catch (error) {
      searchStatus.textContent = error.message;
    } finally {
      search.disabled = false;
    }
  };

  const key = crypto.randomUUID().replaceAll('-', '');
  const endpoint = item ? '/api/cami/tienda/regalos' : '/api/cami/saldo/regalos';
  let pending;
  form.onsubmit = async event => {
    event.preventDefault();
    if (send.disabled || !recipient.value) return;
    pending ??= { key, recipient: recipient.value, ...(item ? { item: item.id } : { amount: Number(amount.value) }) };
    const destination = recipient.selectedOptions[0].textContent;
    const contents = item ? item.name : buttonPrice(pending.amount);
    fields.disabled = send.disabled = close.disabled = true;
    status.textContent = 'Enviando…';
    try {
      const result = await api(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending) });
      onSent(result);
      send.hidden = true;
      close.textContent = 'Cerrar';
      status.textContent = 'Enviaste ' + contents + ' a ' + destination + '.';
    } catch (error) {
      status.textContent = error.message;
      send.disabled = false;
      if (error.temporary) {
        send.textContent = 'Reintentar el mismo regalo';
      } else {
        pending = undefined;
        fields.disabled = false;
        send.textContent = 'Confirmar regalo';
      }
    } finally {
      close.disabled = false;
      if (send.hidden) close.focus();
    }
  };
  dialog.showModal();
}

async function bankPage(body, user) {
  let { balance, daily, movements } = await api('/api/cami/saldo/historial');
  const hero = make('section', '', 'card bank-hero');
  const card = make('div', '', 'bank-card');
  card.append(bankArt('botones', 'bank-card-art'), make('strong', 'Atelier de Peluches'), make('span', user.name));
  const balancePanel = make('div', '', 'bank-balance');
  const amount = make('strong', money.format(balance), 'bank-amount');
  const give = make('button', 'Regalar botones', 'primary');
  give.disabled = balance < 1;
  give.onclick = () => giftDialog(null, balance, result => {
    ({ balance, daily, movements } = result);
    amount.textContent = money.format(balance);
    give.disabled = balance < 1;
    updateHeaderBalance(balance);
    drawHistory();
    drawMovements();
  });
  const balanceActions = make('div', '', 'panel-controls');
  balanceActions.append(give, link('/tienda', 'Ir a la tienda', 'secondary'));
  balancePanel.append(make('h2', 'Botones disponibles'), amount, balanceActions);
  const totals = make('dl', '', 'bank-totals');
  const income = make('dd', '', 'bank-income');
  const expenses = make('dd', '', 'bank-expense');
  totals.append(make('dt', 'Entradas'), income, make('dt', 'Salidas'), expenses);
  hero.append(card, balancePanel, totals);

  const history = make('section', '', 'card bank-history');
  const header = make('div', '', 'bank-history-header');
  const periods = make('select');
  periods.setAttribute('aria-label', 'Período del historial');
  for (const days of [7, 30, 90]) periods.add(new Option(days + ' días', days));
  periods.value = '30';
  header.append(make('h2', 'Historial de botones'), periods);
  const chart = make('div', '', 'bank-chart');
  chart.setAttribute('aria-hidden', 'true');
  const axis = make('div', '', 'bank-chart-axis');
  axis.setAttribute('aria-hidden', 'true');
  const legend = make('p', '', 'bank-legend');
  legend.setAttribute('role', 'status');
  history.append(header, chart, axis, legend);
  const dateLabel = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  function drawHistory() {
    const days = Object.entries(daily).slice(-Number(periods.value));
    const maximum = Math.max(1, ...days.flatMap(([, row]) => [row.income, row.expenses]));
    const sum = days.reduce((total, [, row]) => ({ income: total.income + row.income, expenses: total.expenses + row.expenses }), { income: 0, expenses: 0 });
    income.textContent = '+' + money.format(sum.income);
    expenses.textContent = '−' + money.format(sum.expenses);
    chart.replaceChildren(...days.map(([day, row]) => {
      const bars = make('div', '', 'bank-day');
      bars.title = dateLabel.format(new Date(day)) + ' · Entradas ' + money.format(row.income) + ' · Salidas ' + money.format(row.expenses);
      for (const kind of ['income', 'expenses']) {
        const bar = make('span', '', 'bank-bar bank-bar-' + kind);
        bar.style.height = 100 * row[kind] / maximum + '%';
        bars.append(bar);
      }
      return bars;
    }));
    const dates = [...new Set([days[0]?.[0], days[Math.floor(days.length / 2)]?.[0], days.at(-1)?.[0]].filter(Boolean))];
    axis.replaceChildren(...dates.map(day => make('span', dateLabel.format(new Date(day)))));
    legend.replaceChildren(make('span', periods.value + ' días'), make('span', 'Entradas ' + buttonPrice(sum.income), 'bank-income'),
      make('span', 'Salidas ' + buttonPrice(sum.expenses), 'bank-expense'));
  }
  periods.addEventListener('change', drawHistory);
  drawHistory();

  const activity = make('section', '', 'card bank-activity');
  activity.append(make('h2', 'Últimos movimientos'));
  const list = make('ul', '', 'bank-movements');
  const signed = new Intl.NumberFormat('es', { signDisplay: 'exceptZero' });
  const dateTime = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
  const movementIcons = { work: 'work', 'care reward': 'cuidados' };
  const empty = make('p', 'Todavía no hay movimientos.');
  function drawMovements() {
    list.replaceChildren();
    for (const movement of movements) {
      const game = bankGames[movement.game];
      const row = make('li');
      const art = bankArt(game?.[1] ?? movementIcons[movement.reason] ?? 'botones', 'bank-movement-art');
      const title = make('div');
      title.append(make('strong', game ? game[0] : movement.label));
      if (game) title.append(make('span', movement.label));
      const values = make('div', '', 'bank-movement-values');
      const when = new Date(movement.at * 1000);
      const time = make('time', dateTime.format(when));
      time.dateTime = when.toISOString();
      values.append(make('strong', signed.format(movement.amount), movement.amount < 0 ? 'bank-expense' : 'bank-income'), time);
      row.append(art, title, values);
      list.append(row);
    }
    empty.hidden = Boolean(movements.length);
  }
  activity.append(list, empty);
  drawMovements();
  body.append(hero, history, activity);
}

const shopGuild = 'https://discord.com/channels/1398731590124699788';
const shopCategories = {
  peluche: 'Peluches', chupete: 'Chupetes', panal: 'Pañales', biberon: 'Biberones',
  reliquia: 'Reliquias', juguete: 'Juguetes', placa: 'Placas', accesorio: 'Accesorios', especiales: 'Especiales'
};
const specialShopKinds = new Set(['rol', 'color', 'texto', 'voz', 'apodo', 'bot', 'emoji']);
const shopFields = {
  rol: [['request_name', 'Nombre del rol', 90]],
  color: [['request_name', 'Nombre del rol', 90], ['hex', 'Color hexadecimal (ej. #FFC0CB)', 7]],
  texto: [['channel_name', 'Nombre del canal', 90], ['purpose', 'Uso del canal', 800]],
  voz: [['channel_name', 'Nombre del canal', 90], ['purpose', 'Uso del canal', 800]],
  bot: [['channel', 'ID de tu canal de texto comprado', 20], ['bot_name', 'Nombre del bot', 90], ['bot_description', 'Descripción del bot', 800]]
};
const buttonPrice = value => money.format(value) + ' botones';

function canDecorate(item) {
  return item.kind === 'peluche' || ['panal', 'placa', 'chupete', 'biberon'].includes(item.category);
}

function shopItemArt(item) {
  const art = make('div', '', 'shop-art');
  const personalIcon = item.id === 'atelier-099';
  if (!personalIcon && !item.image && item.symbol) {
    art.append(make('span', item.symbol, 'shop-symbol'));
  } else {
    const image = make('img');
    const fallback = '/atelier/saldo/botones.png';
    image.alt = '';
    image.loading = 'lazy';
    image.width = image.height = 128;
    image.src = personalIcon ? '/atelier/booster-roles/icono.png' : badgeImage(item) || fallback;
    image.onerror = () => { image.onerror = null; image.src = fallback; };
    art.append(image);
  }
  return art;
}

function shopCheckout(item, dialog, onPurchase) {
  const title = make('h2', item.name);
  title.id = 'shop-checkout-title';
  const price = make('p', buttonPrice(item.price), 'shop-price');
  const form = make('form');
  const key = crypto.randomUUID().replaceAll('-', '');
  const fields = shopFields[item.kind] ?? [];
  for (const [name, label, length] of fields) {
    const input = make(length === 800 ? 'textarea' : 'input');
    input.name = name;
    input.maxLength = length;
    input.required = true;
    if (name === 'channel') input.pattern = '[0-9]{17,20}';
    if (name === 'hex') input.pattern = '#[0-9a-fA-F]{6}';
    form.append(field(label, input));
  }
  if (fields.length) form.append(make('p', 'El importe se reserva mientras el equipo revisa la solicitud.'));
  const status = make('p');
  status.setAttribute('role', 'status');
  const actions = make('div', '', 'panel-controls');
  const confirm = make('button', 'Confirmar compra', 'primary');
  const close = make('button', 'Cancelar', 'secondary');
  close.type = 'button';
  close.onclick = () => dialog.close();
  actions.append(confirm, close);
  form.append(actions, status);
  dialog.replaceChildren(title, price, form);
  dialog.showModal();
  dialog.oncancel = event => { if (close.disabled) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    confirm.disabled = close.disabled = true;
    status.textContent = 'Procesando…';
    try {
      const order = await api('/api/cami/tienda/compras', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: item.id, version: item.version, key, details: Object.fromEntries(new FormData(form)) })
      });
      onPurchase(order);
      close.textContent = 'Cerrar';
      status.textContent = ({ completed: 'Compra completada.', pending: 'Solicitud enviada al equipo.',
        refunded: 'El pedido fue reembolsado.' })[order.state] ?? 'Pedido registrado.';
      if (order.state === 'completed' && item.kind === 'emoji') {
        status.textContent = 'Compra completada. Adjunta tu imagen con /emoji-personalizado en Discord.';
        confirm.hidden = true;
        close.focus();
      }
      if (order.state === 'completed' && ['peluche', 'accesorio'].includes(item.kind)) {
        const howTo = item.kind === 'peluche'
          ? 'Equípalo en Decorar perfil, arrástralo a su sitio, ajusta el tamaño y guarda la decoración.'
          : canDecorate(item)
            ? 'Selecciónalo en Decorar perfil para mostrarlo junto a tus roles. Puedes equipar hasta tres iconos.'
            : 'Puedes verlo en Mi inventario o con /coleccion en Discord. Usa /regalar si quieres entregárselo a otro miembro.';
        status.textContent = 'Compra completada. ' + item.name + ' ya está en tu inventario.';
        const instructions = make('p', howTo);
        if (canDecorate(item)) actions.prepend(link('/ajustes#decorar-perfil', 'Decorar perfil', 'primary'));
        form.insertBefore(instructions, actions);
        confirm.hidden = true;
        close.focus();
      }
    } catch (error) {
      status.textContent = error.message;
      confirm.disabled = false;
    } finally {
      close.disabled = false;
    }
  };
}

async function shop(body) {
  const { items, balance, inventory = [] } = await api('/api/cami/tienda');
  let owned = inventory;
  let availableBalance = balance;
  const panel = make('section', '', 'card shop-tools');
  const title = make('h2', 'Catálogo del Atelier');
  const catalogTab = make('button', 'Catálogo', 'secondary');
  const inventoryTab = make('button', 'Mi inventario', 'secondary');
  const choices = make('select');
  choices.setAttribute('aria-label', 'Categoría de la tienda');
  const category = item => specialShopKinds.has(item.kind) ? 'especiales' : item.category || item.kind;
  const categories = [...new Set(items.map(category))];
  categories.sort((a, b) => (shopCategories[a] ?? a).localeCompare(shopCategories[b] ?? b, 'es'));
  for (const key of categories) choices.add(new Option(shopCategories[key] ?? key, key));
  if (categories.includes('peluche')) choices.value = 'peluche';
  choices.disabled = !categories.length;
  const wallet = make('p', '', 'shop-price');
  wallet.setAttribute('role', 'status');
  function updateBalance(value) {
    if (!Number.isSafeInteger(value)) return;
    availableBalance = value;
    wallet.textContent = 'Tu saldo · ' + buttonPrice(value);
    updateHeaderBalance(value);
  }
  updateBalance(balance);
  const list = make('div', '', 'shop-list');
  const dialog = make('dialog', '', 'shop-checkout');
  dialog.setAttribute('aria-labelledby', 'shop-checkout-title');
  function show() {
    const filtered = items.filter(item => category(item) === choices.value);
    list.replaceChildren(...filtered.map(item => {
      const entry = make('article', '', 'card shop-item');
      const details = make('div', '', 'shop-details');
      details.append(make('h3', item.name), make('p', item.description || ''), make('strong', buttonPrice(item.price), 'shop-price'));
      if (item.kind === 'emoji' && owned.some(entry => entry.id === item.id)) {
        details.append(make('strong', 'En propiedad · Usa /emoji-personalizado en Discord'));
      } else if (!Number.isSafeInteger(availableBalance) || availableBalance < item.price) {
        const blocked = make('button', Number.isSafeInteger(availableBalance) ? 'Saldo insuficiente' : 'Saldo no disponible', 'primary');
        blocked.disabled = true;
        details.append(blocked);
      } else if (item.webPurchase) {
        const buy = make('button', 'Comprar', 'primary');
        buy.setAttribute('aria-label', 'Comprar ' + item.name);
        buy.onclick = () => shopCheckout(item, dialog, order => {
          updateBalance(order.balance);
          owned = order.inventory ?? owned;
          show();
        });
        details.append(buy);
      } else {
        details.append(link(shopGuild, 'Comprar en Discord', 'secondary'));
      }
      entry.append(shopItemArt(item), details);
      return entry;
    }));
    if (!filtered.length) list.append(make('p', 'No hay artículos en esta categoría.'));
  }
  function showInventory() {
    list.replaceChildren();
    if (!owned.length) list.append(make('p', 'Todavía no tienes artículos en tu inventario.'));
    for (const item of owned) {
      const entry = make('article', '', 'card shop-item');
      const details = make('div', '', 'shop-details');
      details.append(make('h3', item.name), make('p', 'Cantidad: ' + money.format(item.quantity)));
      if (canDecorate(item)) details.append(link('/ajustes#decorar-perfil', 'Decorar perfil', 'secondary'));
      if (['peluche', 'accesorio'].includes(item.kind)) {
        const gift = make('button', 'Regalar', 'secondary');
        gift.setAttribute('aria-label', 'Regalar ' + item.name);
        gift.onclick = () => giftDialog(item, null, result => {
          owned = result.inventory;
          showInventory();
        });
        details.append(gift);
      }
      entry.append(shopItemArt(item), details);
      list.append(entry);
    }
  }
  function selectShopView(inventorySelected) {
    title.textContent = inventorySelected ? 'Mi inventario' : 'Catálogo del Atelier';
    catalogTab.setAttribute('aria-pressed', String(!inventorySelected));
    inventoryTab.setAttribute('aria-pressed', String(inventorySelected));
    choices.hidden = inventorySelected;
    if (inventorySelected) showInventory();
    else show();
  }
  const tabs = make('div', '', 'shop-view-controls');
  tabs.append(catalogTab, inventoryTab);
  catalogTab.onclick = () => selectShopView(false);
  inventoryTab.onclick = () => selectShopView(true);
  choices.onchange = show;
  panel.append(title, choices, wallet);
  body.append(tabs, panel, list, dialog);
  selectShopView(false);
}

function boosterBenefits(body, user) {
  const intro = make('section', '', 'card booster-benefits');
  const benefits = make('ul', '', 'booster-benefit-list');
  for (const [asset, title, detail] of [
    ['doble-botones', 'Doble de botones', 'Recibe el doble de botones por escribir en Discord y por trabajar con /work.'],
    ['roles-personalizados', 'Dos roles personalizados', 'Crea un rol de color y un título personal. Con el servidor en nivel 2 también puedes subir tu propia imagen de rol.'],
    ['recompensas-ideas', 'Recompensas e ideas', 'Accede a recompensas y propón ideas para el Atelier, Cami y sus proyectos.']
  ]) {
    const item = make('li');
    const art = make('img', '', 'booster-benefit-art');
    art.src = '/atelier/boosters/' + asset + '.webp';
    art.alt = '';
    art.width = art.height = 160;
    item.append(art, make('strong', title), make('span', detail));
    benefits.append(item);
  }
  const actions = make('div', '', 'booster-actions');
  actions.append(link('https://discord.com/channels/1398731590124699788/boosts', 'Boostear el servidor', 'primary'));
  if (!user) actions.append(loginLink('secondary'));
  intro.append(make('h2', 'Ventajas de hacer Boost'), benefits, actions);
  body.append(intro);
}

function iconForm(form, picker) {
  const input = make('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp';
  const preview = make('img', '', 'role-icon-preview');
  preview.alt = 'Vista previa de tu icono';
  preview.width = preview.height = 96;
  preview.hidden = true;
  const save = make('button', 'Equipar imagen', 'primary');
  const remove = make('button', 'Quitar imagen', 'secondary');
  remove.type = 'button';
  remove.hidden = !picker.imageEquipped;
  save.disabled = true;
  const status = make('p', picker.imageEquipped ? 'Tienes una imagen equipada.' : '');
  status.setAttribute('role','status');
  form.append(make('h3','Imagen personalizada'),
    make('p','PNG, JPG o WebP sin animación. Hasta 8 MiB y 16 megapíxeles.'),
    make('p','La imagen reemplaza tu icono actual. Para elegir un objeto de tu inventario, usa /icono en Discord.'),
    field('Selecciona una imagen',input),preview,save,remove,status);
  let url;
  function clearPreview() {
    if (url) URL.revokeObjectURL(url);
    url = null;
    preview.removeAttribute('src');
    preview.hidden = save.disabled = true;
  }
  input.onchange = async () => {
    clearPreview();
    status.textContent = '';
    const file = input.files[0];
    if (!file) return;
    if (!input.accept.split(',').includes(file.type) || !file.size || file.size > 8*1024*1024) {
      status.textContent = 'Elige un PNG, JPG o WebP de hasta 8 MiB.';
      return;
    }
    const source = url = URL.createObjectURL(file);
    preview.src = source;
    try {
      await preview.decode();
      if (url !== source) return;
      if (preview.naturalWidth*preview.naturalHeight > 16000000) {
        clearPreview();
        status.textContent = 'La imagen supera los 16 megapíxeles.';
        return;
      }
      preview.hidden = save.disabled = false;
    } catch {
      if (url !== source) return;
      clearPreview();
      status.textContent = 'No se pudo leer la imagen.';
    }
  };
  async function update(removing) {
    if (input.disabled || (!removing && save.disabled)) return;
    const file = input.files[0];
    input.disabled = save.disabled = remove.disabled = true;
    status.textContent = 'Actualizando Discord…';
    try {
      await api('/api/cami/boosters/icono', {method:'PUT',
        headers:{'Content-Type': removing ? 'application/json' : file.type},
        body:removing ? JSON.stringify({remove:true}) : file});
      input.value = '';
      clearPreview();
      remove.hidden = removing;
      status.textContent = removing ? 'Imagen retirada.' : 'Imagen equipada en Discord.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.disabled = remove.disabled = false;
      save.disabled = preview.hidden;
    }
  }
  form.onsubmit = event => { event.preventDefault(); update(false); };
  remove.onclick = () => update(true);
}

async function boosters(body, user) {
  if (!user) return boosterBenefits(body, user);
  const { eligible, roles, enhanced, iconPicker } = await api('/api/cami/boosters');
  if (!eligible) return boosterBenefits(body, user);

  const panel = make('section', '', 'card booster-editor');
  const picker = make('div', '', 'booster-role-options');
  const heading = make('h2', 'Mis roles Booster');
  panel.append(heading, picker);
  const forms = new Map();
  const buttons = new Map();
  body.append(panel);

  for (const [kind, title] of [['color', 'Rol de color'], ['titulo', 'Título personal'], ...(iconPicker ? [['icono', 'Emoji personalizado']] : [])]) {
    const form = make('form', '', 'booster-form');
    form.hidden = true;
    forms.set(kind, form);
    form.id = 'booster-role-' + kind;
    const option = make('button', '', 'secondary booster-role-option');
    option.type = 'button';
    option.setAttribute('aria-controls', form.id);
    option.setAttribute('aria-expanded', 'false');
    const art = make('img');
    art.src = '/atelier/booster-roles/' + kind + (kind === 'icono' ? '.svg' : '.webp');
    art.alt = '';
    art.width = art.height = 84;
    option.append(art, make('span', title));
    picker.append(option);
    buttons.set(kind, option);
    option.onclick = () => {
      const opening = form.hidden;
      for (const [otherKind, otherForm] of forms) {
        otherForm.hidden = !opening || otherKind !== kind;
        buttons.get(otherKind).setAttribute('aria-expanded', String(!otherForm.hidden));
      }
    };
    if (kind === 'icono') {
      iconForm(form, iconPicker);
      panel.append(form);
      continue;
    }
    const name = make('input');
    name.maxLength = 30;
    name.required = true;
    name.value = roles[kind]?.name ?? '';
    function colorField(label, key, initial) {
      const group = make('fieldset', '', 'booster-color-field');
      const picker = make('input');
      picker.type = 'color';
      picker.value = initial;
      picker.setAttribute('aria-label', 'Elegir ' + label.toLowerCase());
      const hex = make('input');
      hex.type = 'text';
      hex.id = form.id + '-' + key;
      hex.value = picker.value.toUpperCase();
      hex.placeholder = '#RRGGBB';
      hex.autocomplete = 'off';
      hex.spellcheck = false;
      hex.setAttribute('aria-label', label + ' hexadecimal');
      const controls = make('div', '', 'booster-color-controls');
      controls.append(picker, hex);
      group.append(make('legend', label + ' · Hexadecimal'), controls);
      picker.oninput = () => {
        hex.value = picker.value.toUpperCase();
        hex.setCustomValidity('');
      };
      hex.oninput = () => {
        const value = hex.value.trim().replace(/^#/, '');
        const valid = /^[0-9a-f]{6}$/i.test(value);
        hex.setCustomValidity(valid ? '' : 'Escribe seis dígitos hexadecimales, por ejemplo #D684BB.');
        if (valid) picker.value = '#' + value;
      };
      hex.onblur = () => {
        if (hex.validity.valid) hex.value = picker.value.toUpperCase();
      };
      return { group, picker };
    }
    const color = colorField('Color', 'color', roles[kind]?.color || '#d684bb');
    const secondColor = colorField('Segundo color', 'second-color', roles[kind]?.secondColor || '#c7a3f0');
    const style = make('select');
    style.add(new Option('Sólido', 'solido'));
    if (enhanced || roles[kind]?.style === 'degradado') style.add(new Option('Degradado', 'degradado'));
    if (enhanced || roles[kind]?.style === 'holografico') style.add(new Option('Holográfico', 'holografico'));
    style.value = roles[kind]?.style || 'solido';
    function updateColorFields() {
      color.group.hidden = color.group.disabled = style.value === 'holografico';
      secondColor.group.hidden = secondColor.group.disabled = style.value !== 'degradado';
    }
    style.onchange = updateColorFields;
    updateColorFields();
    const submit = make('button', 'Guardar', 'primary');
    const status = make('p');
    status.setAttribute('role','status');
    form.append(make('h3', title), field('Nombre del rol', name));
    if (kind === 'color') form.append(field('Estilo', style), color.group, secondColor.group);
    form.append(submit, status);
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = 'Guardando…';
      try {
        await api('/api/cami/boosters/' + kind, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.value, color: color.picker.value, style: style.value, secondColor: secondColor.picker.value }) });
        status.textContent = 'Rol guardado en Discord.';
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    };
    panel.append(form);
  }
}

async function levelsAdmin(body) {
  const { settings, channels } = await api('/api/cami/niveles');
  const panel = make('section', '', 'card levels-settings');
  const form = make('form');
  panel.append(make('h2', 'Configuración de niveles'),
    make('p', 'Curva Amari · 20n² − 40n + 55 XP acumulados. Los rangos se reemplazan al ascender.'));
  const controls = {};
  const add = (key, title, element) => {
    controls[key] = element;
    element.value = settings[key];
    form.append(field(title, element));
    return element;
  };
  const enabled = add('enabled', 'Activar XP y rangos en Discord', make('input'));
  enabled.type = 'checkbox';
  enabled.checked = settings.enabled;
  form.append(make('p', 'Activa Cami después de desactivar el sistema de niveles de Lurkr en el servidor.'));
  for (const [key, title, min, max] of [
    ['minXp', 'XP mínimo por mensaje', 1, 1000], ['maxXp', 'XP máximo por mensaje', 1, 1000],
    ['seconds', 'Intervalo de XP en segundos', 10, 86400]
  ]) {
    const input = add(key, title, make('input'));
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.required = true;
  }
  for (const [key, title] of [['excludedRoles', 'Roles excluidos'], ['prefixes', 'Prefijos ignorados'], ['announcementLevels', 'Niveles anunciados (vacío: todos)']]) {
    add(key, title + ' · separados por comas', make('input')).value = settings[key].join(', ');
  }
  const channel = make('select');
  channel.add(new Option('Sin anuncios', ''));
  for (const item of channels) channel.add(new Option('#' + item.name, item.id));
  add('announcementChannel', 'Canal de anuncios', channel);
  add('title', 'Título del anuncio', make('input')).maxLength = 256;
  add('message', 'Mensaje de ascenso ({user}, {level})', make('textarea')).maxLength = 4096;
  add('color', 'Color del anuncio', make('input')).type = 'color';
  const gif = add('imageUrl', 'Enlace directo al GIF del anuncio (opcional)', make('input'));
  gif.type = 'url';
  gif.value = settings.imageUrl ?? '';
  gif.maxLength = 2048;
  gif.placeholder = 'https://…/imagen.gif';
  const ranks = make('fieldset');
  ranks.append(make('legend', 'Rangos existentes de Discord'));
  const rankControls = Object.entries(settings.ranks).map(([name, level]) => {
    const input = make('input');
    input.type = 'number';
    input.min = 1;
    input.max = 10000;
    input.required = true;
    input.value = level;
    ranks.append(field(name, input));
    return [name, input];
  });
  const save = make('button', 'Guardar configuración', 'primary');
  const status = make('p');
  status.setAttribute('role', 'status');
  form.append(ranks, save, status);
  form.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    const values = Object.fromEntries(Object.entries(controls).map(([key, input]) => [key, input.value]));
    const split = key => values[key].split(',').map(value => value.trim()).filter(Boolean);
    try {
      await api('/api/cami/niveles', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, enabled: enabled.checked, minXp: Number(values.minXp),
          maxXp: Number(values.maxXp), seconds: Number(values.seconds), excludedRoles: split('excludedRoles'),
          prefixes: split('prefixes'), announcementLevels: split('announcementLevels').map(Number),
          ranks: Object.fromEntries(rankControls.map(([name, input]) => [name, Number(input.value)])) }) });
      status.textContent = 'Configuración guardada.';
    } catch (error) { status.textContent = error.message; }
    finally { save.disabled = false; }
  };
  panel.append(form);
  const migration = make('section', '', 'card levels-settings');
  const upload = make('form');
  const file = make('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.required = true;
  const importButton = make('button', 'Importar progreso', 'primary');
  const imported = make('p');
  imported.setAttribute('role', 'status');
  upload.append(field('Archivo JSON de niveles', file), importButton, imported);
  upload.onsubmit = async event => {
    event.preventDefault();
    importButton.disabled = true;
    imported.textContent = 'Importando…';
    try {
      const result = await api('/api/cami/niveles/importar', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: await file.files[0].text()});
      imported.textContent = money.format(result.updated) + ' de ' + money.format(result.records) + ' registros actualizados.';
    } catch (error) { imported.textContent = error.message; }
    finally { importButton.disabled = false; }
  };
  migration.append(make('h2', 'Importar progreso de Lurkr o Cami'),
    make('p', 'El archivo se valida antes de guardar. Si lo vuelves a importar, conserva el XP ya ganado en Cami.'), upload);
  const backup = make('section', '', 'card levels-settings');
  backup.append(make('h2', 'Exportar niveles'),
    make('p', 'Descarga los niveles y el XP de los miembros en un archivo JSON.'),
    link('/api/cami/niveles/exportar', 'Descargar datos de niveles', 'secondary'));
  body.append(backup, migration, panel);
}

async function plushmakerTools(body) {
  const endpoint = '/api/cami/plushmaker/gifs';
  const { categories } = await api(endpoint);
  const json = { 'Content-Type': 'application/json' };
  function field(form, name, id, element) {
    const label = make('label', name);
    label.htmlFor = id;
    element.id = id;
    form.append(label, element);
  }
  function status() {
    const node = make('p', '', 'plushmaker-status');
    node.setAttribute('role', 'status');
    return node;
  }

  const webhook = make('section', '', 'card plushmaker-card');
  const sendForm = make('form', '', 'plushmaker-form');
  const endpointMessages = '/api/cami/plushmaker/mensajes';
  const channel = make('select');
  channel.required = true;
  channel.add(new Option('Elige un canal', ''));
  const channelStatus = status();
  const channelNames = new Map();
  let guildId;
  const message = make('textarea');
  Object.assign(message, { rows: 4, maxLength: 2000, required: true });
  field(sendForm, 'Canal de Discord', 'plushmaker-channel', channel);
  sendForm.append(channelStatus);
  const editPanel = make('details');
  editPanel.append(make('summary', 'Editar un mensaje enviado'));
  const target = make('input');
  Object.assign(target, { maxLength: 180, placeholder: 'Enlace o ID del mensaje de Discord' });
  field(editPanel, 'Mensaje publicado por Cami', 'plushmaker-message-id', target);
  const load = make('button', 'Cargar mensaje', 'secondary');
  load.type = 'button';
  editPanel.append(load);
  sendForm.append(editPanel);
  field(sendForm, 'Mensaje fuera del embed', 'plushmaker-message', message);

  const includeEmbed = make('input');
  includeEmbed.type = 'checkbox';
  const embedToggle = make('label', '', 'plushmaker-embed-toggle');
  embedToggle.append(includeEmbed, document.createTextNode('Agregar embed'));
  const embedFields = make('fieldset', '', 'plushmaker-form plushmaker-embed-fields');
  embedFields.append(make('legend', 'Contenido del embed'));
  const embedTitle = make('input');
  embedTitle.maxLength = 256;
  const embedDescription = make('textarea');
  Object.assign(embedDescription, { rows: 4, maxLength: 4096 });
  const embedFooter = make('input');
  embedFooter.maxLength = 2048;
  const embedImage = make('input');
  Object.assign(embedImage, { type: 'url', maxLength: 1500, placeholder: 'https://…' });
  const embedColor = make('input');
  Object.assign(embedColor, { type: 'color', defaultValue: '#a83773' });
  field(embedFields, 'Título', 'plushmaker-embed-title', embedTitle);
  field(embedFields, 'Mensaje del embed', 'plushmaker-embed-description', embedDescription);
  const toolbar = make('div', '', 'plushmaker-format');
  toolbar.setAttribute('aria-label', 'Formato del embed');
  function insertFormat(text) {
    const { selectionStart, selectionEnd, value } = embedDescription;
    if (value.length - (selectionEnd - selectionStart) + text.length > embedDescription.maxLength) return;
    embedDescription.setRangeText(text, selectionStart, selectionEnd, 'end');
    embedDescription.focus();
    renderPreview();
  }
  for (const [label, mark] of [['Negrita', '**'], ['Cursiva', '*']]) {
    const button = make('button', label, 'secondary');
    button.type = 'button';
    button.onclick = () => insertFormat(mark + (embedDescription.value.slice(embedDescription.selectionStart, embedDescription.selectionEnd) || 'texto') + mark);
    toolbar.append(button);
  }
  const reference = make('input');
  Object.assign(reference, { placeholder: 'ID de usuario o canal', maxLength: 20, inputMode: 'numeric' });
  reference.setAttribute('aria-label', 'ID para la mención');
  toolbar.append(reference);
  for (const [label, prefix] of [['Mencionar usuario', '@'], ['Mencionar canal', '#']]) {
    const button = make('button', label, 'secondary');
    button.type = 'button';
    button.onclick = () => {
      if (!/^[0-9]{17,20}$/.test(reference.value.trim())) {
        reference.setCustomValidity('Pega un ID de Discord válido.');
        reference.reportValidity();
        reference.setCustomValidity('');
        return;
      }
      insertFormat('<' + prefix + reference.value.trim() + '>');
    };
    toolbar.append(button);
  }
  const emojis = make('select');
  emojis.setAttribute('aria-label', 'Insertar emoji');
  for (const emoji of ['Emojis', '🧸', '🌷', '💖', '✨', '🎉', '👏', '📌', '✅', '💯']) emojis.add(new Option(emoji));
  emojis.onchange = () => {
    if (emojis.selectedIndex) insertFormat(emojis.value);
    emojis.selectedIndex = 0;
  };
  toolbar.append(emojis);
  embedFields.append(toolbar);
  field(embedFields, 'Pie del embed', 'plushmaker-embed-footer', embedFooter);
  field(embedFields, 'URL de la imagen', 'plushmaker-embed-image', embedImage);
  const imagePreview = make('img', '', 'plushmaker-image-preview');
  Object.assign(imagePreview, { alt: 'Vista previa de la imagen del embed', referrerPolicy: 'no-referrer', hidden: true });
  const imageStatus = status();
  const preview = make('section', '', 'plushmaker-embed-preview');
  const previewTitle = make('strong');
  const previewBody = make('div');
  const previewFooter = make('small');
  preview.append(previewTitle, previewBody, imagePreview, previewFooter);
  embedFields.append(make('h3', 'Vista previa del embed'), preview, imageStatus);
  function renderPreview() {
    preview.style.borderInlineStartColor = embedColor.value;
    previewTitle.textContent = embedTitle.value;
    previewFooter.textContent = embedFooter.value;
    const parts = embedDescription.value.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|<[@#][0-9]{17,20}>)/);
    previewBody.replaceChildren(...parts.map(part => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return make('strong', part.slice(2, -2));
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return make('em', part.slice(1, -1));
      if (/^<[@#][0-9]{17,20}>$/.test(part)) {
        const id = part.slice(2, -1);
        return make('span', part[1] + (part[1] === '#' ? channelNames.get(id) ?? id : id), 'plushmaker-mention');
      }
      return document.createTextNode(part);
    }));
  }
  for (const input of [embedTitle, embedDescription, embedFooter, embedColor]) input.oninput = renderPreview;
  function previewImage() {
    const source = embedImage.value.trim();
    imagePreview.hidden = true;
    imagePreview.removeAttribute('src');
    imageStatus.textContent = '';
    if (!includeEmbed.checked || !source) return;
    try {
      const parsed = new URL(source);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
      imageStatus.textContent = 'Cargando imagen…';
      imagePreview.src = parsed.href;
    } catch {
      imageStatus.textContent = 'Usa un enlace HTTPS directo a la imagen.';
    }
  }
  imagePreview.onload = () => {
    imagePreview.hidden = false;
    imageStatus.textContent = '';
  };
  imagePreview.onerror = () => {
    imagePreview.hidden = true;
    imageStatus.textContent = 'No se pudo mostrar la imagen.';
  };
  embedImage.onchange = previewImage;
  field(embedFields, 'Color', 'plushmaker-embed-color', embedColor);
  function toggleEmbed() {
    embedFields.hidden = embedFields.disabled = !includeEmbed.checked;
    message.required = !includeEmbed.checked;
    renderPreview();
    previewImage();
  }
  includeEmbed.onchange = toggleEmbed;
  toggleEmbed();
  sendForm.append(embedToggle, embedFields);
  const includeReward = make('input');
  includeReward.type = 'checkbox';
  const rewardToggle = make('label', '', 'plushmaker-embed-toggle');
  rewardToggle.append(includeReward, document.createTextNode('Agregar botón de recompensa'));
  const rewardFields = make('fieldset', '', 'plushmaker-form');
  rewardFields.append(make('legend', 'Recompensa de la publicación'));
  const rewardAmount = make('input');
  Object.assign(rewardAmount, { type: 'number', min: '1', max: '1000000', step: '1', value: '1000', required: true });
  field(rewardFields, 'Botones por persona', 'plushmaker-reward-amount', rewardAmount);
  const rewardDuration = make('input');
  Object.assign(rewardDuration, { type: 'number', min: '1', max: '43200', step: '1', value: '24', required: true });
  field(rewardFields, 'Disponible durante', 'plushmaker-reward-duration', rewardDuration);
  const rewardUnit = make('select');
  for (const [value, label] of [['1', 'Minutos'], ['60', 'Horas'], ['1440', 'Días']]) rewardUnit.add(new Option(label, value));
  rewardUnit.value = '60';
  field(rewardFields, 'Unidad de tiempo', 'plushmaker-reward-unit', rewardUnit);
  const rewardInfo = make('p', 'Cada persona puede reclamar una sola vez. Duración máxima: 30 días. El importe se entrega completo, sin multiplicador Boost.');
  const rewardEditInfo = make('p');
  function toggleReward() {
    includeReward.disabled = editPanel.open;
    rewardFields.hidden = rewardFields.disabled = editPanel.open || !includeReward.checked;
    rewardInfo.hidden = editPanel.open;
    rewardEditInfo.hidden = !editPanel.open;
    rewardDuration.max = String(43200 / Number(rewardUnit.value));
  }
  includeReward.onchange = rewardUnit.onchange = toggleReward;
  sendForm.append(rewardToggle, rewardFields, rewardInfo, rewardEditInfo);
  toggleReward();
  const send = make('button', 'Enviar mensaje', 'primary');
  const sendStatus = status();
  sendForm.append(send, sendStatus);
  let loaded;
  function targetId() {
    const value = target.value.trim();
    if (/^[0-9]{17,20}$/.test(value)) return value;
    const link = /^https:\/\/(?:discord\.com|discordapp\.com)\/channels\/([0-9]{17,20})\/([0-9]{17,20})\/([0-9]{17,20})\/?$/.exec(value);
    if (link && link[1] === guildId && link[2] === channel.value) return link[3];
  }
  function updateSendButton() {
    send.textContent = editPanel.open ? 'Guardar cambios' : 'Enviar mensaje';
  }
  editPanel.ontoggle = () => {
    updateSendButton();
    toggleReward();
    rewardEditInfo.textContent = 'Las recompensas se configuran al publicar un mensaje nuevo. Editar el contenido conserva el plazo y los reclamos.';
    if (!editPanel.open && loaded) {
      loaded = undefined;
      sendStatus.textContent = '';
    }
  };
  load.onclick = async () => {
    const messageId = targetId();
    if (!messageId || !channel.reportValidity()) {
      sendStatus.textContent = 'Elige el canal del mensaje e indica su enlace o ID.';
      return;
    }
    const channelId = channel.value;
    loaded = undefined;
    load.disabled = send.disabled = true;
    sendStatus.textContent = 'Cargando mensaje…';
    try {
      const draft = await api(endpointMessages, { method: 'POST', headers: json,
        body: JSON.stringify({ action: 'load', channelId, messageId }) });
      if (!editPanel.open || channel.value !== channelId || targetId() !== messageId) {
        sendStatus.textContent = 'Vuelve a cargar el mensaje para editarlo.';
        return;
      }
      loaded = { messageId, channelId };
      message.value = draft.message;
      includeEmbed.checked = Boolean(draft.embed);
      embedTitle.value = draft.embed?.title ?? '';
      embedDescription.value = draft.embed?.description ?? '';
      embedFooter.value = draft.embed?.footer ?? '';
      embedImage.value = draft.embed?.image ?? '';
      embedColor.value = draft.embed?.color ?? embedColor.defaultValue;
      loaded.color = draft.embed?.color;
      rewardEditInfo.textContent = draft.reward
        ? 'Recompensa: ' + money.format(draft.reward.amount) + ' botones por persona. Vence: ' + new Date(draft.reward.expires * 1000).toLocaleString('es') + '. Editar el texto no reinicia el plazo ni los reclamos.'
        : 'Este mensaje no tiene recompensa. Puedes configurar una al publicar un mensaje nuevo.';
      toggleEmbed();
      sendStatus.textContent = 'Mensaje cargado. Edita los campos y guarda los cambios.';
    } catch (error) {
      sendStatus.textContent = error.message;
    } finally { load.disabled = send.disabled = false; }
  };
  sendForm.onsubmit = async event => {
    event.preventDefault();
    const editing = editPanel.open;
    if (editing && (!loaded || loaded.messageId !== targetId() || loaded.channelId !== channel.value)) {
      sendStatus.textContent = 'Carga el mensaje antes de guardar los cambios.';
      return;
    }
    load.disabled = send.disabled = true;
    sendStatus.textContent = editing ? 'Guardando…' : 'Enviando…';
    try {
      const payload = { channelId: channel.value, message: message.value };
      if (editing) Object.assign(payload, { action: 'edit', messageId: loaded.messageId });
      if (!editing && includeReward.checked) {
        const amount = Number(rewardAmount.value);
        const durationMinutes = Number(rewardDuration.value) * Number(rewardUnit.value);
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000 || !Number.isSafeInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 43200) {
          throw new Error('Indica un importe de 1 a 1.000.000 de botones y una duración de 1 minuto a 30 días.');
        }
        payload.reward = { amount, durationMinutes };
      }
      if (includeEmbed.checked) {
        payload.embed = { title: embedTitle.value, description: embedDescription.value,
          footer: embedFooter.value, image: embedImage.value, color: embedColor.value };
        if (editing && loaded.color === null && embedColor.value === embedColor.defaultValue) delete payload.embed.color;
      }
      const result = await api(endpointMessages, { method: 'POST', headers: json, body: JSON.stringify(payload) });
      sendStatus.textContent = editing ? 'Mensaje actualizado en Discord.' : 'Cami publicó el mensaje. El borrador sigue aquí.';
      if (result.messageUrl) {
        const permalink = link(result.messageUrl, 'Abrir en Discord');
        permalink.target = '_blank';
        permalink.rel = 'noopener noreferrer';
        sendStatus.append(' ', permalink);
      }
    } catch (error) {
      sendStatus.textContent = error.message;
    } finally { load.disabled = send.disabled = false; }
  };
  webhook.append(make('h2', 'Publicar con Cami'), sendForm);
  channelStatus.textContent = 'Cargando canales…';
  api(endpointMessages).then(directory => {
    guildId = directory.guildId;
    for (const room of directory.channels) {
      channelNames.set(room.id, room.name);
      channel.add(new Option('#' + room.name + (room.category ? ' · ' + room.category : ''), room.id));
    }
    channelStatus.textContent = directory.channels.length ? '' : 'No hay canales donde puedas publicar con Cami.';
  }).catch(error => { channelStatus.textContent = error.message; });

  const gallery = make('section', '', 'card plushmaker-card');
  const category = make('select');
  for (const item of categories) category.add(new Option(item.name + ' (' + item.count + ')', item.id));
  const previews = make('ul', '', 'plushmaker-gallery');
  previews.setAttribute('aria-label', 'Imágenes de la categoría');
  const galleryStatus = status();
  const gifForm = make('form', '', 'plushmaker-form');
  const urls = make('textarea');
  Object.assign(urls, { rows: 2, placeholder: 'Un enlace HTTPS por línea' });
  const file = make('input');
  Object.assign(file, { type: 'file', accept: 'image/gif,image/png,image/jpeg,image/webp' });
  field(gifForm, 'Enlaces de imágenes', 'plushmaker-gif-urls', urls);
  field(gifForm, 'O sube un archivo', 'plushmaker-gif-file', file);
  const add = make('button', 'Agregar a la galería', 'primary');
  gifForm.append(add);

  function showImages(items) {
    previews.replaceChildren(...items.map(({ src }, index) => {
      const thumb = make('img');
      Object.assign(thumb, { src, alt: 'Imagen ' + (index + 1), loading: 'lazy', referrerPolicy: 'no-referrer' });
      const open = link(src, '', 'plushmaker-thumbnail');
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.append(thumb);
      thumb.addEventListener('error', () => {
        thumb.hidden = true;
        open.append(make('span', 'Abrir imagen ' + (index + 1)));
      });
      const row = make('li');
      row.append(open);
      return row;
    }));
  }
  let request = 0;
  function categoryUrl(id) { return endpoint + '?categoria=' + encodeURIComponent(id); }
  async function loadCategory() {
    const id = category.value;
    if (!id) return;
    const token = ++request;
    previews.replaceChildren();
    galleryStatus.textContent = 'Cargando galería…';
    try {
      const { items } = await api(categoryUrl(id));
      if (token !== request) return;
      showImages(items);
      galleryStatus.textContent = items.length ? '' : 'Esta categoría todavía no tiene imágenes.';
    } catch (error) {
      if (token === request) galleryStatus.textContent = error.message;
    }
  }
  category.onchange = loadCategory;
  gifForm.onsubmit = async event => {
    event.preventDefault();
    const links = urls.value.trim();
    const upload = file.files[0];
    if (Boolean(links) === Boolean(upload)) {
      galleryStatus.textContent = 'Elige un archivo o pega enlaces para agregar.';
      return;
    }
    if (upload && upload.size > 10 * 1024 * 1024) {
      galleryStatus.textContent = 'El archivo puede ocupar como máximo 10 MiB.';
      return;
    }
    const id = category.value;
    ++request;
    add.disabled = category.disabled = true;
    galleryStatus.textContent = 'Guardando…';
    try {
      const { items } = await api(categoryUrl(id), { method: 'POST',
        headers: upload ? { 'Content-Type': upload.type || 'application/octet-stream' } : json,
        body: upload || JSON.stringify({ links }) });
      const item = categories.find(entry => entry.id === id);
      category.selectedOptions[0].textContent = item.name + ' (' + items.length + ')';
      showImages(items);
      urls.value = file.value = '';
      galleryStatus.textContent = 'Galería actualizada.';
    } catch (error) {
      galleryStatus.textContent = error.message;
    } finally { add.disabled = category.disabled = false; }
  };
  gallery.append(make('h2', 'Galería de GIF e imágenes'));
  field(gallery, 'Categoría', 'plushmaker-category', category);
  gallery.append(previews, gifForm, galleryStatus);
  if (!categories.length) {
    category.disabled = add.disabled = true;
    galleryStatus.textContent = 'No hay categorías disponibles.';
  }
  const cinema = make('section', '', 'card plushmaker-card');
  const booth = make('a', 'Abrir cabina de cine', 'primary');
  booth.href = '/cine';
  cinema.append(make('h2', 'Cine del Atelier'), make('p', 'Prepara la cola y dirige la función en Discord.'), booth);
  body.append(cinema, webhook, gallery);
  await loadCategory();
}

async function renderPage(account, initialRanking) {
  const body = find('workspace-body');
  if (!body) return;
  const status = find('profile-status');
  const heading = find('page-title');
  const publicPage = path.startsWith('/perfil/');
  if (publicPage) heading.closest('.workspace-head').hidden = true;
  heading.textContent = path === '/perfil' ? 'Mi perfil' : sections.find(([href]) => href === path)?.[1] ??
    ({ '/cuenta': 'Cuenta', '/ajustes': 'Ajustes', '/saldo': 'Saldo', '/niveles': 'Administrar niveles', '/plushmaker': 'Herramientas Plushmaker' }[path] || 'Perfil');
  document.title = heading.textContent + ' · Atelier de Peluches';
  const user = account.user;
  try {
    if (path === '/comandos') return renderCommands(body);
    if (publicPage) {
      const profile = await api('/api/cami/perfiles/' + path.split('/').at(-1));
      const canvas = profileCanvas(profile, true);
      body.append(canvas);
      body.closest('.workspace').setAttribute('aria-labelledby', 'public-profile-name');
      document.title = profile.name + ' · Atelier de Peluches';
      return;
    }
    if (!user && account.problem === 'discord') {
      const panel = make('section', '', 'card sign-in-panel');
      panel.append(make('p', 'Discord no pudo comprobar tu sesión en este momento.'), retryButton());
      body.append(panel);
      return;
    }
    if (path === '/boosters') return await boosters(body, user);
    if (!user) {
      const result = new URLSearchParams(location.search).get('login');
      const panel = make('section', '', 'card sign-in-panel');
      const issue = ({ secreto: 'El administrador debe actualizar el Client Secret en Cloudflare.',
        miembro: 'Tu cuenta debe pertenecer al servidor de El Atelier.', discord: 'Discord no respondió. Inténtalo de nuevo.',
        cancelado: 'El inicio de sesión se canceló o venció.' })[result];
      panel.append(make('p', issue || (account.mode === 'discord' ? (path === '/rankings' ? 'Entra con Discord para ver las clasificaciones del servidor.' : 'Entra con Discord para continuar.') : 'El acceso con Discord está pendiente de configuración.')));
      if (account.mode === 'discord') panel.append(loginLink());
      body.append(panel);
      return;
    }
    if (path === '/rankings') return await rankings(body, initialRanking);
    if (path === '/tienda') return await shop(body);
    if (path === '/saldo') return await bankPage(body, user);
    if (path === '/niveles') return await levelsAdmin(body);
    if (path === '/plushmaker') return await plushmakerTools(body);
    if (path === '/roles') {
      const edit = find('workspace-link');
      edit.href = '/ajustes#editar-roles';
      edit.textContent = 'Editar mis roles';
      edit.hidden = false;
      return renderRoles(body, await api('/api/cami/roles'));
    }
    if (path === '/perfil' || path === '/cuenta') {
      const publicLink = find('workspace-link');
      publicLink.href = '/perfil/' + user.id;
      publicLink.textContent = 'Ver perfil público';
      publicLink.hidden = false;
    }
    const profile = await api('/api/cami/cuenta');
    if (path === '/ajustes') {
      const roleEditor = make('section', '', 'card role-editor');
      roleEditor.id = 'editar-roles';
      const decorEditor = make('section', '', 'card decoration-editor');
      decorEditor.id = 'decorar-perfil';
      body.append(profileEditor(profile), roleEditor, decorEditor);
      await Promise.all([renderRoleEditor(roleEditor), renderDecorationEditor(decorEditor, profile)]);
      if (location.hash === '#editar-roles') roleEditor.scrollIntoView();
      if (location.hash === '#decorar-perfil') decorEditor.scrollIntoView();
    } else {
      const actions = make('div', '', 'profile-edit-actions');
      actions.append(link('/ajustes', 'Editar perfil', 'secondary'),
        link('/ajustes#decorar-perfil', 'Decorar perfil', 'secondary'));
      const canvas = profileCanvas(profile);
      body.append(actions, canvas);
    }
  } catch (error) {
    status.textContent = error.message;
    status.hidden = false;
    if (error.temporary) body.append(retryButton());
  }
}

let portalSession;
function loadPortalAccount() {
  return portalSession ??= api('/api/session');
}

async function boot() {
  const actions = mountShell();
  const initialRanking = path === '/rankings'
    ? fetchRanking('botones', 1).then(data => ({ data }), error => ({ error }))
    : null;
  let account;
  try { account = await loadPortalAccount(); }
  catch (error) { account = { mode: 'unavailable', user: null, problem: error.temporary ? 'discord' : undefined }; }
  showMenu(actions, account);
  document.dispatchEvent(new CustomEvent('atelier:account', { detail: account }));
  await renderPage(account, initialRanking);
}
if (!location.hostname.endsWith('.discordsays.com')) boot();
