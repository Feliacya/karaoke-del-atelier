import { DurableObject } from 'cloudflare:workers';
import { atelierOrigin, canEditHomepage, discordIdentity } from './discord.js';

const slots = ['hero', 'rewards', 'cami'];
const maxSections = 8;
const sectionId = /^section-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxImageBytes = 1024 * 1024;
const fields = {
  heading: 70, introduction: 700, rewardsHeading: 70, rewardsIntro: 500,
  chatTitle: 60, chatText: 350, workTitle: 60, workText: 350,
  shopTitle: 60, shopText: 350, heroAlt: 150, rewardsAlt: 150, camiAlt: 150, heroCredit: 120,
  offersHeading: 70, offersLevels: 350, offersRoles: 350, offersBoost: 350, offersCommunity: 350
};

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function invalid(message) {
  return json({ error: message }, 400);
}

function imageMime(buffer) {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 12));
  const ascii = new TextDecoder().decode(bytes);
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => bytes[i] === byte)) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

let cachedDiscordCounts;

function validDiscordCounts(counts) {
  return counts && [counts.members, counts.online].every(count => Number.isSafeInteger(count) && count >= 0);
}

async function loadDiscordCounts(env) {
  try {
    const origin = new URL(env.CAMI_API_ORIGIN?.trim());
    if (origin.protocol === 'https:' && !origin.username && !origin.password) {
      const response = await fetch(new URL('/discord/conteos', origin), {
        redirect: 'manual', signal: AbortSignal.timeout(5500)
      });
      if (response.ok) {
        const counts = await response.json();
        if (validDiscordCounts(counts)) return counts;
      }
    }
  } catch {
    // A problem with Cami should not prevent the public Discord fallback.
  }
  try {
    const response = await fetch('https://discord.com/api/v10/invites/stprzJgt66?with_counts=true', {
      redirect: 'manual', signal: AbortSignal.timeout(4500)
    });
    if (response.ok) {
      const invite = await response.json();
      if (invite.guild?.id === '1398731590124699788') {
        return { members: invite.approximate_member_count, online: invite.approximate_presence_count };
      }
    }
  } catch {
    // The invite remains usable even if both counters are temporarily unavailable.
  }
}

let discordCountsRequest;

async function discordCounts(env) {
  if (cachedDiscordCounts?.expires > Date.now()) return json(cachedDiscordCounts.counts);
  discordCountsRequest ??= loadDiscordCounts(env).finally(() => { discordCountsRequest = undefined; });
  const counts = await discordCountsRequest;
  if (validDiscordCounts(counts)) {
    const publicCounts = { members: counts.members, online: counts.online };
    cachedDiscordCounts = { counts: publicCounts, expires: Date.now() + 60_000 };
    return json(publicCounts);
  }
  return cachedDiscordCounts ? json(cachedDiscordCounts.counts) : json({}, 503);
}

export async function homepageRoute(request, env, url) {
  if (request.method === 'GET' && url.pathname === '/api/portada/discord') return discordCounts(env);
  const store = env.HOMEPAGE.getByName('portada');
  if (request.method === 'GET' && url.pathname === '/api/portada') return json(await store.read());
  const slot = url.pathname.slice('/api/portada/imagen/'.length);
  if (request.method === 'GET' && url.pathname.startsWith('/api/portada/imagen/') &&
      (slots.includes(slot) || sectionId.test(slot))) {
    const image = await store.readImage(slot);
    if (!image) return json({ error: 'Imagen no disponible.' }, 404);
    return new Response(image.bytes, {
      headers: { 'Content-Type': image.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    });
  }
  if (request.method !== 'PUT' || url.pathname !== '/api/portada') return json({ error: 'Ruta no disponible.' }, 404);
  const expectedOrigin = atelierOrigin(env)?.origin ?? url.origin;
  if (request.headers.get('Origin') !== expectedOrigin) return json({ error: 'Origen inválido.' }, 403);
  const account = await discordIdentity(request, env);
  if (!canEditHomepage(account.user)) return json({ error: 'Tu cuenta no tiene permiso para editar la portada.' }, 403);
  if (Number(request.headers.get('Content-Length')) > (slots.length + maxSections) * maxImageBytes + 65_536) {
    return invalid('Puedes subir hasta 1 MiB por imagen.');
  }

  let form;
  try { form = await request.formData(); }
  catch { return invalid('No pudimos leer el formulario.'); }
  const rawVersion = form.get('version');
  const version = Number(rawVersion);
  if (typeof rawVersion !== 'string' || !/^\d+$/.test(rawVersion) || !Number.isSafeInteger(version)) {
    return invalid('Recarga la portada e inténtalo de nuevo.');
  }
  const content = {};
  for (const [key, limit] of Object.entries(fields)) {
    const value = form.get(key);
    if (value === null && (key.startsWith('offers') || key === 'heroCredit' || key === 'camiAlt')) continue;
    const optional = key.endsWith('Alt') || key === 'heroCredit';
    if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > limit) {
      return invalid('Revisa los textos. Completa los campos obligatorios y respeta su longitud máxima.');
    }
    content[key] = value.trim();
  }

  if (['heroX', 'heroY', 'heroZoom'].some(key => form.has(key))) {
    const frame = {};
    for (const [key, min, max] of [['heroX', 0, 100], ['heroY', 0, 100], ['heroZoom', 100, 200]]) {
      const raw = form.get(key);
      const value = Number(raw);
      if (typeof raw !== 'string' || !/^\d+$/.test(raw) || value < min || value > max) {
        return invalid('Revisa los ajustes de encuadre de la imagen.');
      }
      frame[key] = value;
    }
    Object.assign(content, frame);
  }

  let sections = null;
  if (form.has('sectionsEdition')) {
    const ids = form.getAll('sectionId');
    if (ids.length > maxSections || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !sectionId.test(id))) {
      return invalid('Puedes agregar hasta ocho apartados válidos.');
    }
    sections = [];
    for (const id of ids) {
      const title = form.get(id + 'Title');
      const text = form.get(id + 'Text');
      const alt = form.get(id + 'Alt');
      if (typeof title !== 'string' || title.length > 70 || typeof text !== 'string' || text.length > 1600 ||
          typeof alt !== 'string' || alt.length > 150) {
        return invalid('Revisa la longitud de los textos de los apartados.');
      }
      sections.push({ id, title: title.trim(), text: text.trim(), alt: alt.trim() });
    }
  }
  const edits = {};
  for (const item of [...slots, ...(sections ?? []).map(section => section.id)]) {
    const file = form.get(item + 'Image');
    const restore = form.has(item + 'Restore');
    if (file instanceof File && file.size) {
      if (restore) return invalid('Elige entre subir una imagen o usar la opción de restaurar o quitar.');
      if (file.size > maxImageBytes) return invalid('Puedes subir hasta 1 MiB por imagen.');
      const bytes = await file.arrayBuffer();
      const type = imageMime(bytes);
      if (!type) return invalid('Usa una imagen PNG, JPG, WebP o GIF válida.');
      edits[item] = { type, bytes };
    } else if (restore) {
      edits[item] = null;
    }
  }
  const result = await store.save(version, content, edits, sections);
  if (!result) return json({ error: 'La portada cambió mientras la editabas. Recárgala antes de guardar.' }, 409);
  return result.error ? invalid(result.error) : json(result);
}

export class AtelierHomepage extends DurableObject {
  async read() {
    const page = await this.ctx.storage.get('page');
    return { version: 0, content: null, images: {}, sections: [], ...page };
  }

  readImage(slot) {
    return this.ctx.storage.get('image:' + slot);
  }

  async save(version, content, edits, sections) {
    return this.ctx.storage.transaction(async transaction => {
      const previous = await transaction.get('page') ?? { version: 0, images: {} };
      if (previous.version !== version) return null;
      const updatedSections = sections ?? previous.sections ?? [];
      for (const section of updatedSections) {
        const hasImage = section.id in edits ? Boolean(edits[section.id]) : Boolean(previous.images[section.id]);
        if (!section.title && !section.text && !hasImage) {
          return { error: 'Añade texto o una imagen en cada apartado, o quita los apartados vacíos.' };
        }
      }
      const next = { version: version + 1, content: { ...previous.content, ...content }, images: { ...previous.images }, sections: updatedSections };
      const activeIds = new Set(updatedSections.map(section => section.id));
      for (const section of previous.sections ?? []) {
        if (activeIds.has(section.id) || !next.images[section.id]) continue;
        await transaction.delete('image:' + section.id);
        delete next.images[section.id];
      }
      for (const [slot, image] of Object.entries(edits)) {
        if (image) {
          await transaction.put('image:' + slot, image);
          next.images[slot] = next.version;
        } else {
          await transaction.delete('image:' + slot);
          delete next.images[slot];
        }
      }
      await transaction.put('page', next);
      return next;
    });
  }
}
