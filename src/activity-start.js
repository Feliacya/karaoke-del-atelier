import { stitchInput } from './stitch.js';
import { telephoneInput } from './telephone.js';

// Persist the deadline with the room so reconnects and extra seats never restart it.
export function startActivity(room, now, kv) {
  const waiting = room.stitch?.phase === 'waiting' ||
    (room.drawing?.mode === 'normal' && !room.drawing.telephone);
  if (!room.channel || !waiting) return;
  const online = [...room.members.values()].filter(member => !member.disconnectedUntil);
  if (online.length < 2) {
    delete room.startAt;
    return;
  }
  room.startAt ??= now + 10000;
  if (now < room.startAt) return;
  if (!online.some(member => member.id === room.host)) room.host = online[0].id;
  const host = room.members.get(room.host);
  if (room.stitch) stitchInput(room, host, {type:'stitch-start'}, now);
  else telephoneInput(room, host, {type:'telephone-start'}, kv, now);
  delete room.startAt;
}
