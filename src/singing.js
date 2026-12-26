// Durable room state serializes simultaneous requests and preserves FIFO order.
export function singingTurn(room,id,action) {
  const queue=room.singers;
  if (!queue) return false;
  const previous = queue[0];
  if (action==='sing' && !queue.includes(id)) queue.push(id);
  else if (action==='leave-song' && queue.includes(id)) queue.splice(queue.indexOf(id),1);
  else return false;
  if (room.current && Boolean(previous) !== Boolean(queue.length)) {
    const now = Date.now();
    const {position,playing,at} = room.playback;
    room.playback = {position:position + (playing ? Math.max(0,now-at)/1000 : 0),
      at:now,playing:queue.length > 0};
  }
  return true;
}
