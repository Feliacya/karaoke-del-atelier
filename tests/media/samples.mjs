import { readFileSync } from 'node:fs';
export const webm = readFileSync(new URL('sample.webm', import.meta.url));
export function mp4(size) {
  const source = readFileSync(new URL('sample.mp4', import.meta.url));
  if (!size) return source;
  const bytes = new Uint8Array(size);
  bytes.set(source);
  new DataView(bytes.buffer).setUint32(source.length, size-source.length);
  bytes.set(new TextEncoder().encode('free'),source.length+4);
  return bytes;
}
