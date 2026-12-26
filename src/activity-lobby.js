const games=new Set(['karaoke','draw','bingo','stitch','thinkie','tops']);

export function gameRooms(rooms,game) {
  return rooms.filter(room=>games.has(game) && room.mode===game && (!room.visibility || room.visibility==='public'));
}

export function availableRooms(rooms) {
  return rooms.filter(room=>games.has(room.mode) && (!room.visibility || room.visibility==='public')
    && (room.available || room.canReturn));
}

export function roomAction(room) {
  if (room.canReturn) return {label:'Volver',disabled:false};
  if (room.available) return {label:'Unirme',disabled:false};
  return {label:room.count>=room.capacity?'Llena':'En curso',disabled:true};
}

export function invitationCode(text,game) {
  const url=new URL(text.trim());
  const code=url.searchParams.get('sala');
  if (!games.has(game) || url.origin!=='https://atelierdepeluches.com' ||
      url.pathname!=='/juegos' || url.searchParams.get('modo')!==game ||
      !code || !/^[A-Za-z0-9_-]{12}$/.test(code)) throw new Error('Invitación inválida');
  return code;
}
