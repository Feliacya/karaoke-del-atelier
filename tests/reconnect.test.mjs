import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { createBingo, bingoInput, bingoView } from '../src/bingo.js';
import { roomSummary, visibleRooms } from '../src/game-rooms.js';

// Load the actual message handler under Node without starting Cloudflare.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === 'cloudflare:workers') return { shortCircuit:true, url:'data:text/javascript,export class DurableObject {}' };
    return next(name, context);
  },
  load(url, context, next) {
    if (url.endsWith('/thinkie-bank.json')) return {
      shortCircuit:true, format:'module', source:'export default ' + readFileSync(new URL(url), 'utf8')
    };
    return next(url, context);
  }
});
const { KaraokeRoom, default: worker } = await import('../src/index.js');
hooks.deregister();

const code = 'example-room';
function connection(account) {
  let session = { joining:true, code, windowStart:Date.now(), count:0,
    identity:account ? { id:account, name:'Alex' } : null };
  return {
    readyState:WebSocket.OPEN, messages:[],
    deserializeAttachment:() => structuredClone(session),
    serializeAttachment:value => { session = structuredClone(value); },
    send(raw) { this.messages.push(JSON.parse(raw)); },
    close(reason) { this.closed = reason; this.readyState = WebSocket.CLOSED; }
  };
}
function fixture(mode, account='A') {
  const old = connection('A');
  old.serializeAttachment({...old.deserializeAttachment(), id:'player'});
  const next = connection(account);
  const player = { id:'player', discordId:'A', name:'Alex', generation:2, mic:true, picks:['saved'], token:'first' };
  const room = { code, originalHost:player.id, host:player.id, members:new Map([[player.id,player]]), ...mode };
  const service = new KaraokeRoom();
  service.env = {};
  service.turnTasks = [];
  service.ctx = {waitUntil:task=>service.turnTasks.push(task), getWebSockets:()=>[old,next], storage:{kv:{get:()=>room}}};
  service.broadcast = async () => {};
  const join = () => service.webSocketMessage(next, JSON.stringify({type:'join',name:'Alex',code}));
  return { room, player, old, next, join, service };
}

for (const [game, mode] of Object.entries({
  bingo:{bingo:{phase:'playing'}}, karaoke:{contest:{phase:'singing'}}, tops:{top:{turns:['player']}},
  draw:{drawing:{mode:'normal',telephone:{}}}, stitch:{stitch:{phase:'playing'}},
  thinkie:{thinkie:{phase:'playing'}}
})) {
  test(game + ' permite continuar con la misma cuenta durante la partida', async () => {
    const {room, player, old, next, join, service} = fixture(mode);
    assert.equal(roomSummary(room).available, game==='bingo');
    await join();
    assert.equal(old.closed,4001);
    assert.equal(next.messages[0].mode,game);
    assert.equal(next.messages[0].id,player.id);
    assert.deepEqual(next.messages[0].picks,['saved']);
    assert.equal(room.members.size,1);
    assert.equal(player.generation,3);
    assert.equal(player.mic,false);
    assert.notEqual(player.token,'first');
    await service.removeMember(old);
    assert.equal(player.disconnectedUntil,null);
  });
}

test('una sala llena conserva la plaza y el anfitrión durante la reserva', async () => {
  const {room,player,join,next} = fixture({});
  for (let i=1;i<20;i++) room.members.set(i,{id:i});
  player.disconnectedUntil = Date.now()+30000;
  room.host=1;
  await join();
  assert.equal(room.members.size,20);
  assert.equal(room.host,player.id);
  assert.equal(next.messages[0].type,'welcome');
});

test('otra cuenta e invitados con el mismo apodo no recuperan la plaza', async () => {
  for (const account of ['B',null]) {
    const {old,next,join} = fixture({top:{turns:['player']}},account);
    await join();
    assert.equal(next.messages[0].type,'error');
    assert.equal(old.readyState,WebSocket.OPEN);
  }
});

test('la contraseña y el vencimiento de la reserva siguen vigentes', async () => {
  const locked = fixture({password:{}});
  await locked.join();
  assert.match(locked.next.messages[0].message,/contraseña/);
  const expired = fixture({originalHost:'other'});
  expired.player.disconnectedUntil = Date.now()-1000;
  await expired.join();
  assert.match(expired.next.messages[0].message,/reserva/);
});

test('un invitado puede volver desde el navegador original', async () => {
  const {player,service,next} = fixture({},null);
  delete player.discordId;
  await service.webSocketMessage(next,JSON.stringify({type:'resume',id:player.id,token:player.token}));
  assert.equal(next.messages[0].id,player.id);
});

test('la lista ofrece Volver solo al titular y omite los identificadores de Discord', () => {
  const {room,player} = fixture({stitch:{phase:'playing'}});
  player.disconnectedUntil = 30000;
  room.members.set('other',{id:'other',discordId:'B'});
  const rooms = [roomSummary(room), {visibility:'private'}];
  const viewer = id => ({user:{id}});
  const listings = visibleRooms(rooms,viewer('A'),10000);
  assert.equal(listings.length,1);
  const [listing] = listings;
  assert.equal(listing.canReturn,true);
  assert.equal(listing.available,false);
  assert.equal('seats' in listing,false);
  assert.equal('hostDiscordId' in listing,false);
  assert.equal(visibleRooms(rooms,viewer('C'),10000)[0].canReturn,false);
  assert.equal(visibleRooms(rooms,viewer('A'),30000)[0].canReturn,false);
  assert.equal(visibleRooms(rooms,{mode:'guest'},10000)[0].canReturn,false);
});


test('TURN credentials are sent privately to the active socket after welcome', async () => {
  const { service, next, room, player } = fixture({});
  service.turnCredentials = { get: async () => ({ iceServers: [{ urls: 'turns:relay.example:443', username: 'temporary', credential: 'temporary-password' }], expiresAt: 1234 }) };
  service.env = { TURN_KEY_ID: 'server-key-id', TURN_KEY_API_TOKEN: 'server-key-secret' };
  next.serializeAttachment({...next.deserializeAttachment(),id:player.id,generation:player.generation});
  service.queueTurnCredentials(next, room, player);
  await Promise.all(service.turnTasks);
  assert.equal(next.messages[0].type, 'ice-servers');
  assert.equal(next.messages[0].iceServers[0].username, 'temporary');
  assert.equal(JSON.stringify(next.messages).includes('server-key-secret'), false);
});

test('TURN failures keep the room open, with no provider response or key in client errors', async () => {
  const { service, next, room, player } = fixture({});
  service.turnCredentials = { get: async () => { throw new Error('sensitive provider response'); } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    next.serializeAttachment({...next.deserializeAttachment(),id:player.id,generation:player.generation});
  service.queueTurnCredentials(next, room, player);
    await Promise.all(service.turnTasks);
    assert.equal(next.messages[0].turnError, true);
    assert.equal(next.closed, undefined);
    assert.equal(JSON.stringify(next.messages).includes('sensitive provider response'), false);
  } finally { console.warn = warn; }
});

test('a departed member cannot receive newly generated TURN credentials', async () => {
  const { service, next, room, player } = fixture({});
  service.turnCredentials = { get: async () => { room.members.delete(player.id); return { iceServers: [] }; } };
  next.serializeAttachment({...next.deserializeAttachment(),id:player.id,generation:player.generation});
  service.queueTurnCredentials(next, room, player);
  await Promise.all(service.turnTasks);
  assert.equal(next.messages.length, 0);
});

test('public audio configuration exposes only status, never the TURN key', async () => {
  const response = await worker.fetch(new Request('https://example.com/api/juegos/audio-config'), { TURN_KEY_ID: 'private-id', TURN_KEY_API_TOKEN: 'private-secret' }, {});
  const result = await response.json();
  assert.deepEqual(result, {turnConfigured:true, provider:'cloudflare'});
});

test('Bingo repairs missed draws and marks on clock sync only for the requesting player', async()=>{
  const {createBingo,bingoSync}=await import('../src/bingo.js');
  const bingo=createBingo();
  const {service,old,next}=fixture({bingo});
  bingo.phase='playing';
  bingo.cards.player={card:Array.from({length:25},(_,i)=>i+1),marks:[12]};
  const before=bingoSync(bingo,'player');
  bingo.called.push(1);
  bingo.cards.player.marks.push(0);
  const clock=sync=>service.webSocketMessage(old,JSON.stringify({type:'clock',sent:12,bingoSync:sync}));
  await clock(before);
  assert.deepEqual(old.messages.map(m=>m.type),['bingo-state','clock']);
  assert.deepEqual(old.messages[0].marks,[12,0]);
  assert.deepEqual(old.messages[0].called,[1]);
  await clock(old.messages[0].sync);
  assert.equal(old.messages.at(-1).type,'clock');
  assert.equal(old.messages.length,3);
  assert.equal(next.messages.length,0);
});

test('final Bingo alarm removes the listing, closes members and retains pending prizes',async()=>{
 const {service,room,old,next}=fixture({bingo:{phase:'finished',closesAt:Date.now()-1}});
 const pending=Date.now()+60000;
 const entries=new Map([['room',room],['reward',{next:pending}]]);
 let listing,scheduled;
 service.ctx.storage={kv:{get:key=>entries.get(key),delete:key=>entries.delete(key),
  list:({prefix})=>new Map([...entries].filter(([key])=>key.startsWith(prefix)))},
  setAlarm:async at=>{scheduled=at},deleteAlarm:async()=>{scheduled=null}};
 service.syncDirectory=(code,summary)=>{listing=[code,summary]};
 await service.alarm();
 assert.deepEqual(listing,[code,null]);
 assert.equal(entries.has('room'),false);
 assert.equal(old.closed,4005);
 assert.equal(next.closed,undefined);
 assert.equal(scheduled,pending);
});

test('authenticated room stops processing messages when the login expires or is revoked',async()=>{
  for (const expired of [true,false]) {
    const {service,old}=fixture({});
    let checks=0;
    service.env={ATELIER_ORIGIN:'https://atelier.test',ATELIER_SESSION_SECRET:'test-only-session-secret-32-characters',
      DISCORD_CLIENT_ID:'example',DISCORD_CLIENT_SECRET:'example-secret',DISCORD_BOT_TOKEN:'test',
      DISCORD_GUILD_ID:'123456789012345678',
      SESSION_REVOCATIONS:{getByName:()=>({active:async()=>{checks++;return false;}})}};
    old.serializeAttachment({...old.deserializeAttachment(),checkedAt:Date.now()-61000,
      grant:{id:'test',userId:'A',exp:Date.now()+(expired?-1000:60000)}});
    await service.webSocketMessage(old,JSON.stringify({type:'clock',sent:12}));
    assert.equal(old.closed,4006);
    assert.equal(checks,expired?0:1);
    assert.equal(old.messages.length,0);
  }
});

test('solo el creador puede expulsar y la exclusión persiste entre dispositivos',async()=>{
  const {service,room,old,next,join}=fixture({bingo:{phase:'waiting'}},'B');
  await join();
  const id=next.deserializeAttachment().id;
  const token=room.members.get(id).token;
  const remove=(socket,target)=>service.webSocketMessage(socket,JSON.stringify({type:'room-remove',target}));
  await remove(next,'player');
  await remove(old,'player');
  assert.equal(room.members.size,2);
  room.bingo.phase='playing';
  await remove(old,id);
  assert.equal(room.members.size,2);
  room.bingo.phase='waiting';
  await remove(old,id);
  assert.equal(room.members.size,1);
  assert.equal(next.closed,4007);
  const stored=structuredClone(room);
  service.ctx.storage.kv.get=()=>stored;
  for(const msg of [{type:'join',code},{type:'resume',id,token}]) {
    const another=connection('B');
    await service.webSocketMessage(another,JSON.stringify(msg));
    assert.equal(another.closed,4007);
  }
  const other=connection('C');
  await service.webSocketMessage(other,JSON.stringify({type:'join',code}));
  assert.equal(other.messages[0].type,'welcome');
});

test('una conexión anterior o de otra cuenta no puede recibir datos ni desconectar al titular',async()=>{
  for(const changes of [{generation:1},{identity:{id:'B'}}]){
    const {old,service,room,player}=fixture({});
    old.serializeAttachment({...old.deserializeAttachment(),...changes});
    service.sendToRoom(room,{type:'state'});
    await service.webSocketMessage(old,JSON.stringify({type:'mic',active:false}));
    await service.removeMember(old);
    assert.equal(old.messages.length,0);
    assert.equal(old.closed,4001);
    assert.equal(player.mic,true);
    assert.ok(!player.disconnectedUntil);
  }
});

test('las valoraciones requieren participantes distintos y puntuaciones válidas',async()=>{
  const {scoring,vote}=await import('../src/scoring.js');
  const score=scoring([{id:'one'},{id:'two'}]);
  for(const bad of [-1,0,11,3.5,'8',null]) assert.equal(vote(score,'one','two','two',bad),false);
  assert.equal(vote(score,'one','one','one',5),false);
  assert.equal(vote(score,'one','absent','absent',5),false);
  assert.deepEqual(score.votes,{});
  assert.equal(vote(score,'one','two','two',10),true);
  score.result=[];
  assert.equal(vote(score,'one','two','two',1),false);
  assert.equal(score.votes.two.one,10);
});

test('el directorio oculta las exclusiones y conserva el titular durante una desconexión',()=>{
  const {room,player}=fixture({});
  player.disconnectedUntil=Date.now()+30000;
  room.host='temporary';
  room.members.set('temporary',{id:'temporary',discordId:'B'});
  room.excluded=new Set(['removed-account']);
  const listing=roomSummary(room);
  const visible=id=>visibleRooms([listing],{user:{id}});
  assert.deepEqual(visible('removed-account'),[]);
  assert.equal(visible('B')[0].canDelete,false);
  assert.equal(visible('A')[0].canDelete,true);
  assert.equal(JSON.stringify(visible('B')).includes('removed-account'),false);
});

test('el anfitrión provisional no puede cerrar la sala del creador',async()=>{
  const {room,service,player}=fixture({});
  player.disconnectedUntil=Date.now()+30000;
  room.host='temporary';
  room.members.set('temporary',{id:'temporary',discordId:'B',token:'temporary-token'});
  const response=await service.fetch(new Request('https://room.test/close-public-room',{
    method:'DELETE',headers:{'X-Room-Token':'temporary-token'}
  }));
  assert.equal(response.status,403);
});

test('al caducar la sesión deja de recibir actualizaciones aunque siga conectada',()=>{
  const {service,old,room}=fixture({});
  service.env={ATELIER_ORIGIN:'https://atelier.test',ATELIER_SESSION_SECRET:'test-only-session-secret-32-characters',
    DISCORD_CLIENT_ID:'example',DISCORD_CLIENT_SECRET:'example-secret',DISCORD_BOT_TOKEN:'test',
    DISCORD_GUILD_ID:'123456789012345678',SESSION_REVOCATIONS:{}};
  for(const exp of [Date.now()-1000,Date.now()+60000]){
    old.serializeAttachment({...old.deserializeAttachment(),checkedAt:Date.now(),grant:{userId:'A',exp}});
    service.sendToRoom(room,{type:'state'});
  }
  assert.equal(old.messages.length,1);
});

test('el límite de chat sobrevive a una reconexión y se recupera tras la pausa',async()=>{
  const {service,old,next,room,player,join}=fixture({bingo:{phase:'waiting'}});
  service.ctx.storage.kv.put=()=>{};
  const post=(socket,now)=>service.addChatMessage(socket,room,player,{requestId:crypto.randomUUID(),text:'Hola'},now);
  for(let i=0;i<8;i++) post(old,10000+i*1000);
  await join();
  post(next,18000);
  assert.equal(room.chat.length,8);
  assert.match(next.messages.at(-1).error,/Espera/);
  post(next,25000);
  assert.equal(room.chat.length,9);
});


test('Bingo admite una cuenta nueva durante la ronda con cartón privado y conserva el tablero',async()=>{
 const {service,room,player,next,join}=fixture({bingo:createBingo()},'B');
 room.members.set('second',{id:'second',discordId:'C',name:'Otra persona'});
 bingoInput(room,player,{type:'bingo-start',round:room.bingo.round},Date.now(),message=>{throw Error(message)});
 room.bingo.called=[3,19];room.bingo.last=19;
 const before=structuredClone({deck:room.bingo.deck,called:room.bingo.called,cards:room.bingo.cards});
 await join();const id=next.deserializeAttachment().id;
 assert.equal(next.messages[0].type,'welcome');assert.equal(room.members.size,3);assert.equal(room.host,player.id);
 const view=bingoView(room,id);assert.equal(view.card.length,25);assert.equal(view.card[12],0);assert.deepEqual(view.marks,[12]);assert.equal(view.joinedMidRound,true);
 assert.deepEqual(room.bingo.called,before.called);assert.deepEqual(room.bingo.deck,before.deck);assert.deepEqual(room.bingo.cards.player,before.cards.player);
 assert.equal('cards' in view,false);assert.equal('deck' in view,false);assert.equal(roomSummary(room).available,true);
 const again=connection('B');await service.webSocketMessage(again,JSON.stringify({type:'join',code}));
 assert.equal(again.messages[0].id,id);assert.deepEqual(bingoView(room,id).card,view.card);
 // Once a seat reservation has been removed, the same verified account still keeps its ticket.
 room.members.delete(id);const later=connection('B');await service.webSocketMessage(later,JSON.stringify({type:'join',code}));
 const restored=later.deserializeAttachment().id;assert.notEqual(restored,id);assert.deepEqual(bingoView(room,restored).card,view.card);
 assert.equal(Object.values(room.bingo.cards).filter(t=>t.discordId==='B').length,1);
});

test('la entrada tardía a Bingo sigue respetando aforo y expulsiones',async()=>{
 for(const excluded of [false,true]){
  const {room,next,join}=fixture({bingo:createBingo()},'B');room.bingo.phase='playing';
  if(excluded)room.excluded=new Set(['B']);else for(let i=1;i<20;i++)room.members.set('full'+i,{id:'full'+i});
  await join();assert.equal(Object.keys(room.bingo.cards).length,0);
  if(excluded)assert.equal(next.closed,4007);else assert.match(next.messages[0].message,/llena/);
 }
});
