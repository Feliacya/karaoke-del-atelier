import test from 'node:test';
import assert from 'node:assert/strict';
import { startActivity } from '../src/activity-start.js';

function lobby() {
  return {channel:{id:'channel'}, host:'a', members:new Map([['a',{id:'a'}],['b',{id:'b'}]])};
}

for (const game of ['stitch','telephone']) {
  test(game + ' requires two connected players for ten seconds', () => {
    const room = lobby();
    if (game === 'stitch') room.stitch = {phase:'waiting'};
    else room.drawing = {mode:'normal',seconds:90};
    startActivity(room, 0);
    assert.equal(room.startAt,10000);
    room.members.get('a').disconnectedUntil = 20000;
    startActivity(room, 5000);
    assert.equal(room.startAt,undefined);
    room.members.set('c',{id:'c'});
    startActivity(room, 6000);
    room.members.set('d',{id:'d'});
    startActivity(room, 15999);
    assert.equal(room.startAt,16000);
    startActivity(room, 16000);
    assert.equal(room.startAt,undefined);
    assert.equal(room.host,'b');
    assert.deepEqual(room.stitch?.order ?? room.drawing.telephone.players.map(p=>p.id),['b','c','d']);
  });
}
test('Free drawing and standalone web rooms never count down', () => {
  for (const room of [{...lobby(),drawing:{mode:'free'}},{...lobby(),channel:null,stitch:{phase:'waiting'}}]) {
    startActivity(room,0);
    assert.equal(room.startAt,undefined);
  }
});
