'use strict';

function roleLabel(name) {
  // Match Cami's convention of separating a decorative prefix with a middle dot.
  const label = name.split(/[・·]/).at(-1) ?? '';
  return label.replace(/^[\p{P}\p{S}\p{Cf}\s]+|[\p{S}\p{Cf}\s]+$/gu, '');
}

async function showPortalAccount() {
  const login = document.getElementById('portal-login');
  const status = document.getElementById('profile-status');
  try {
    const response = await fetch('/api/session' + (status ? '?roles=1' : ''));
    if (!response.ok) throw new Error();
    const { mode, user, problem, roles, rolesUnavailable, booster } = await response.json();
    if (!status) {
      if (mode === 'discord' && !user) {
        login.textContent = 'Entrar con Discord';
        login.href = '/auth/discord?volver=%2Fperfil';
      }
      return;
    }

    if (!user) {
      const result = new URLSearchParams(location.search).get('login');
      status.textContent = mode !== 'discord' ? 'El acceso con Discord está pendiente de configuración.' :
        result === 'secreto' ? 'El secreto de Discord está configurado con el ID de la aplicación. El administrador debe actualizarlo en Cloudflare.' :
        result === 'miembro' || problem === 'membership' ? 'Para entrar, tu cuenta debe pertenecer al servidor de El Atelier.' :
        result === 'discord' || problem === 'discord' ? 'Discord no respondió. Inténtalo de nuevo.' :
        result === 'cancelado' ? 'El inicio de sesión se canceló o venció. Puedes intentarlo de nuevo.' :
        'Entra con Discord para consultar tu cuenta y tus roles.';
      login.hidden = mode !== 'discord';
      return;
    }

    status.hidden = true;
    document.getElementById('profile-account').hidden = false;
    document.getElementById('profile-name').textContent = user.name;
    const avatar = document.getElementById('profile-avatar');
    if (user.avatar) {
      avatar.src = user.avatar;
      avatar.hidden = false;
    }
    document.getElementById('profile-roles').hidden = false;
    const rolesStatus = document.getElementById('roles-status');
    const labels = (roles ?? []).map(role => roleLabel(role.name)).filter(Boolean);
    if (!labels.length) {
      rolesStatus.textContent = rolesUnavailable ? 'No pudimos cargar los nombres de tus roles.' : 'No tienes roles asignados.';
      rolesStatus.hidden = false;
    }
    const list = document.getElementById('roles-list');
    for (const label of labels) {
      const item = document.createElement('li');
      item.textContent = label;
      list.append(item);
    }
    document.getElementById('profile-booster').hidden = booster !== true;
  } catch {
    if (status) status.textContent = 'No pudimos comprobar tu sesión. Recarga la página para volver a intentarlo.';
  }
}

showPortalAccount();
