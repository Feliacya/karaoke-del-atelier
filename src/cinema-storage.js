import { videoRange } from './karaoke-videos.js';

export const PART = 16 * 1024 * 1024;
export const MAX = 16 * 1024 ** 3;
const invalid = (error, status=400) => Response.json({error}, {status});
const key = id => 'films/'+id;
const types = ['video/mp4','video/webm'];
const starts = (bytes, at, ...signature) => signature.every((byte,i)=>bytes[at+i]===byte);

export async function serveFilm(bucket, request, film) {
  const range = videoRange(request.headers.get('Range'),film.size);
  if (!range) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+film.size}});
  const [start,end] = range;
  const length = end-start+1;
  const object = await bucket.get(key(film.id), {range:{offset:start,length}});
  if (!object) return invalid('Vídeo no disponible.',404);
  const partial = request.headers.has('Range');
  const headers = new Headers({'Content-Type':film.type,'Content-Length':String(length),
    'Cache-Control':'private, no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'});
  if (partial) headers.set('Content-Range',`bytes ${start}-${end}/${film.size}`);
  return new Response(object.body,{status:partial?206:200,headers});
}

// One active upload per projection booth. Only metadata and R2 receipts live in the DO.
export async function uploadFilm(storage,bucket,request,url) {
  const {kv} = storage;
  const owner = request.headers.get('X-Cinema-User');
  if (!owner) return invalid('Falta la identidad de la cabina.',403);
  const pending = kv.get('pending');
  if (url.pathname === '/begin') {
    if (pending) return invalid('Ya hay una subida en curso.',409);
    const {title,duration,size,type} = await request.json().catch(()=>null) ?? {};
    if (typeof title !== 'string' || !title.trim() || !types.includes(type) ||
        !Number.isFinite(duration) || duration<=0 || duration>43200 ||
        !Number.isSafeInteger(size) || size<32 || size>MAX) return invalid('Formato, tamaño o duración no válidos.');
    if ([...kv.list({prefix:'film:'})].length>=100) return invalid('La biblioteca está llena.',409);
    const id = crypto.randomUUID();
    const upload = await bucket.createMultipartUpload(key(id), {httpMetadata:{contentType:type}});
    const expires = Date.now()+86400000;
    await storage.setAlarm(expires);
    kv.put('pending',{owner,uploadId:upload.uploadId,expires,parts:[],film:{id,title:title.trim().slice(0,100),duration,size,type}});
    return Response.json({id,partSize:PART});
  }
  if (!pending || pending.film.id!==url.searchParams.get('id')) return invalid('La subida ya no está activa.',409);
  const {film,parts,uploadId} = pending;
  const upload = bucket.resumeMultipartUpload(key(film.id),uploadId);
  if (url.pathname === '/cancel') {
    await upload.abort();
    kv.delete('pending');
    return Response.json({ok:true});
  }
  if (pending.owner!==owner || pending.expires<=Date.now()) return invalid('Subida no disponible.',403);
  const total = Math.ceil(film.size/PART);
  if (url.pathname === '/part') {
    const n = Number(url.searchParams.get('part'));
    if (!Number.isInteger(n) || n<1 || n>total || n>parts.length+1) return invalid('Parte fuera de orden.');
    if (parts[n-1]) return Response.json({ok:true});
    const expected = Math.min(PART,film.size-(n-1)*PART);
    if (!request.body || Number(request.headers.get('Content-Length'))!==expected) return invalid('Tamaño de parte incorrecto.');
    let body = request.body;
    if (n===1) {
      body = new Uint8Array(await request.arrayBuffer());
      if (body.length!==expected || !(film.type==='video/mp4' ? starts(body,4,102,116,121,112) :
          starts(body,0,26,69,223,163) && new TextDecoder().decode(body.subarray(0,4096)).includes('webm')))
        return invalid('El contenido no corresponde al formato indicado.');
    }
    parts.push(await upload.uploadPart(n,body));
    kv.put('pending',pending);
    return Response.json({ok:true});
  }
  if (url.pathname !== '/finish' || parts.length!==total) return invalid('Faltan partes del vídeo.');
  const result = await upload.complete(parts);
  if (result.size!==film.size) {
    await bucket.delete(key(film.id));
    kv.delete('pending');
    return invalid('El archivo está incompleto.');
  }
  kv.put('film:'+film.id,film);
  kv.delete('pending');
  return Response.json({id:film.id});
}
