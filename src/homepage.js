import { DurableObject } from 'cloudflare:workers';
import { atelierOrigin, canEditHomepage, discordIdentity } from './discord.js';

const slots = ['hero', 'rewards'];
const maxImageBytes = 1024 * 1024;
const fields = {
  heading: 70, introduction: 700, rewardsHeading: 70, rewardsIntro: 500,
  chatTitle: 60, chatText: 350, workTitle: 60, workText: 350,
  shopTitle: 60, shopText: 350, heroAlt: 150, rewardsAlt: 150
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

export async function homepageRoute(request, env, url) {
  const store = env.HOMEPAGE.getByName('portada');
  if (request.method === 'GET' && url.pathname === '/api/portada') return json(await store.read());
  const slot = url.pathname.match(/^\/api\/portada\/imagen\/(hero|rewards)$/)?.[1];
  if (request.method === 'GET' && slot) {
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
  if (Number(request.headers.get('Content-Length')) > 2 * maxImageBytes + 32_768) {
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
    const optional = key.endsWith('Alt');
    if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > limit) {
      return invalid('Revisa los textos. Completa los campos obligatorios y respeta su longitud máxima.');
    }
    content[key] = value.trim();
  }

  const edits = {};
  for (const item of slots) {
    const file = form.get(item + 'Image');
    const restore = form.has(item + 'Restore');
    if (file instanceof File && file.size) {
      if (restore) return invalid('Elige entre subir una imagen o restaurar la original.');
      if (file.size > maxImageBytes) return invalid('Puedes subir hasta 1 MiB por imagen.');
      const bytes = await file.arrayBuffer();
      const type = imageMime(bytes);
      if (!type) return invalid('Usa una imagen PNG, JPG, WebP o GIF válida.');
      edits[item] = { type, bytes };
    } else if (restore) {
      edits[item] = null;
    }
  }
  const result = await store.save(version, content, edits);
  if (!result) return json({ error: 'La portada cambió mientras la editabas. Recárgala antes de guardar.' }, 409);
  return json(result);
}

export class AtelierHomepage extends DurableObject {
  async read() {
    return await this.ctx.storage.get('page') ?? { version: 0, content: null, images: {} };
  }

  readImage(slot) {
    return this.ctx.storage.get('image:' + slot);
  }

  async save(version, content, edits) {
    return this.ctx.storage.transaction(async transaction => {
      const previous = await transaction.get('page') ?? { version: 0, images: {} };
      if (previous.version !== version) return null;
      const next = { version: version + 1, content, images: { ...previous.images } };
      for (const slot of slots) {
        if (!(slot in edits)) continue;
        if (edits[slot]) {
          await transaction.put('image:' + slot, edits[slot]);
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
