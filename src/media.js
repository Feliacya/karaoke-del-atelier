import { imageSize } from 'image-size';

const ascii = (bytes, start, n) => String.fromCharCode(...bytes.subarray(start, start+n));
const png = [137,80,78,71,13,10,26,10];

const crcTable = Uint32Array.from({length:256}, (_,n) => {
  for (let i=0; i<8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});

function pngStructure(bytes, view) {
  let data = false, frames = 0, expected = 0;
  const pixels = view.getUint32(16) * view.getUint32(20);
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    const tag = ascii(bytes,at+4,4);
    if (at === 8 && (tag !== 'IHDR' || size !== 13)) return false;
    if (size > bytes.length-at-12) return false;
    let crc = 0xffffffff;
    for (let i=at+4; i<at+8+size; i++) crc = crcTable[(crc^bytes[i]) & 255] ^ (crc >>> 8);
    if (view.getUint32(at+8+size) !== (~crc >>> 0)) return false;
    if (tag === 'acTL') {
      if (size !== 8 || expected) return false;
      expected = view.getUint32(at+8);
      if (!expected || expected > 300 || expected*pixels > 80000000) return false;
    }
    if (tag === 'fcTL') frames++;
    if (tag === 'IDAT' && size) data = true;
    at += size + 12;
    if (tag === 'IEND') return !size && data && frames === expected && at === bytes.length;
  }
  return false;
}

function gifStructure(bytes, pixels) {
  const palette = flags => flags & 128 ? 6 << (flags & 7) : 0;
  let at = 13 + palette(bytes[10]), frames = 0;
  while (at < bytes.length) {
    const tag = bytes[at++];
    if (tag === 59) return frames > 0 && at === bytes.length;
    if (tag === 44) {
      if (++frames > 300 || frames * pixels > 80000000 || at+10 >= bytes.length) return false;
      const width = bytes[at+4] + 256*bytes[at+5], height = bytes[at+6] + 256*bytes[at+7];
      if (!width || !height || width*height > pixels) return false;
      at += 10 + palette(bytes[at+8]);
      if (!bytes[at]) return false;
    } else if (tag === 33) at++;
    else return false;
    while (at < bytes.length && bytes[at]) at += bytes[at]+1;
    at++;
  }
  return false;
}

function webpStructure(bytes, view, pixels) {
  let frames = 0, data = false, at = 12;
  while (at + 8 <= bytes.length) {
    const tag = ascii(bytes,at,4);
    const length = view.getUint32(at+4,true);
    if (tag === 'ANMF' && (length < 24 || ++frames > 300 || frames*pixels > 80000000)) return false;
    if ((tag === 'VP8 ' || tag === 'VP8L') && length > 4) data = true;
    at += 8 + length + (length & 1);
  }
  return at === bytes.length && (data || frames > 0);
}

// Inspect bounded uploads. This checks container structure, not codec decoding.
export function imageMime(buffer) {
  const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (b.length < 24) return null;
  const view = new DataView(b.buffer,b.byteOffset,b.length);
  let type;
  if (png.every((v,i)=>b[i]===v) && pngStructure(b,view)) type='png';
  else if (b[0]===255 && b[1]===216 && b[2]===255 && b.at(-2)===255 && b.at(-1)===217) type='jpg';
  else if (/^GIF8[79]a$/.test(ascii(b,0,6))) type='gif';
  else if (ascii(b,0,4)==='RIFF' && ascii(b,8,4)==='WEBP' && view.getUint32(4,true)+8===b.length) type='webp';
  else return null;
  try {
    const size = imageSize(b);
    const pixels = size.width * size.height;
    if (size.type !== type || !pixels || pixels > 16000000) return null;
    if (type === 'webp' && !webpStructure(b,view,pixels)) return null;
    if (type === 'gif' && !gifStructure(b,pixels)) return null;
    return type === 'jpg' ? 'image/jpeg' : 'image/'+type;
  } catch { return null; }
}
