import { DurableObject } from 'cloudflare:workers';
import { control, programme, sync } from './cinema.js';
import { serveFilm, uploadFilm } from './cinema-storage.js';


const invalid = (error, status=400) => Response.json({error}, {status});

export class CinemaRoom extends DurableObject {
  snapshot() {
    const kv = this.ctx.storage.kv;
    const state = kv.get('programme') ?? programme();
    const now = Date.now();
    const revision = state.revision;
    sync(state, now);
    if (revision !== state.revision) kv.put('programme', state);
    return {state, now};
  }

  async fetch(request) {
    const url = new URL(request.url);
    const storage = this.ctx.storage;
    const kv = storage.kv;
    const manager = request.headers.get('X-Cinema-Manager') === '1';
    if (request.method === 'GET') {
      const {state, now} = this.snapshot();
      if (url.pathname === '/state') {
        const library = manager ? [...kv.list({prefix:'film:'})].map(([,film])=>film) : undefined;
        const pending = manager ? kv.get('pending')?.film : undefined;
        return Response.json({...state, now, library, pending});
      }
      const id = url.searchParams.get('id');
      if (url.pathname !== '/media' || !id || (!manager && state.queue[0]?.id !== id)) return invalid('Fuera de cartelera.',404);
      const film = kv.get('film:'+id);
      return film ? serveFilm(this.env.FILMS,request,film) : invalid('Vídeo no disponible.',404);
    }
    // Each chunk is tied to an authenticated upload owner. Only a fresh role check
    // can start, publish or cancel an upload, even if the role changes mid-transfer.
    const ownPart = url.pathname === '/part' && request.headers.has('X-Cinema-User');
    if ((!manager && !ownPart) || request.method !== 'POST') return invalid('Solo Plushmakers.',403);
    if (['/begin','/part','/finish','/cancel'].includes(url.pathname)) {
      if (this.uploading) return invalid('Hay otra operación en curso.',409);
      this.uploading = true;
      try { return await uploadFilm(storage,this.env.FILMS,request,url); }
      finally { this.uploading = false; }
    }
    if (url.pathname !== '/control') return invalid('Acción desconocida.');
    const action = await request.json().catch(()=>null);
    const {state, now} = this.snapshot();
    if (action?.revision !== state.revision) return invalid('La función ha cambiado. Vuelve a intentarlo.',409);
    if (['add','delete'].includes(action.type)) {
      const film = kv.get('film:'+action.id);
      if (!film || this.deleting?.has(film.id)) return invalid('No se encontró el vídeo.',404);
      if (state.queue.some(row=>row.id === film.id)) return invalid('El vídeo ya está en la cola.',409);
      if (action.type === 'add') state.queue.push(film);
      else {
        this.deleting ??= new Set();
        this.deleting.add(film.id);
        try {
          await this.env.FILMS.delete('films/'+film.id);
          kv.delete('film:'+film.id);
          return Response.json({ok:true});
        } finally { this.deleting.delete(film.id); }
      }
      state.revision++;
    } else if (!control(state, action, now)) return invalid('Acción no disponible.',409);
    kv.put('programme',state);
    return Response.json({ok:true});
  }

  async alarm() {
    const storage = this.ctx.storage;
    const pending = storage.kv.get('pending');
    if (!pending) return;
    if (this.uploading || pending.expires>Date.now()) return storage.setAlarm(Math.max(pending.expires, Date.now()+60000));
    this.uploading = true;
    try {
      await this.env.FILMS.resumeMultipartUpload('films/'+pending.film.id,pending.uploadId).abort();
      storage.kv.delete('pending');
    } finally { this.uploading = false; }
  }
}
