import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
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
    assert.equal(roomSummary(room).available, false);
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
