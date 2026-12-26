import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceStitch,stitchInput,stitchView} from '../src/stitch.js';

function wonRoom(){
  const room={host:'a',members:new Map(['a','b'].map(id=>[id,{id,name:id}])),stitch:{phase:'waiting'}};
  stitchInput(room,room.members.get('a'),{type:'stitch-start'},0);
  const game=room.stitch;
  game.hands[game.active]=[{id:500,face:7,color:game.color}];
  stitchInput(room,room.members.get(game.active),{type:'stitch-play',turn:game.turn,card:500},100);
  return room;
}
test('Unicarta shows one shared five-second countdown before a fresh deal',()=>{
  const room=wonRoom();
  const turn=room.stitch.turn;
  for(const id of room.members.keys()) assert.equal(stitchView(room,id).restartAt,5100);
  assert.equal(stitchInput(room,room.members.get('a'),{type:'stitch-rematch',turn},200),false);
  assert.equal(advanceStitch(room,5099),false);
  assert.equal(advanceStitch(room,5100),true);
  assert.ok(room.stitch.matchCode);
  assert.ok(room.stitch.turn>turn);
  assert.equal(room.stitch.phase,'playing');
  for(const hand of Object.values(room.stitch.hands)) assert.equal(hand.length,6);
  assert.equal(advanceStitch(room,5101),false);
});
test('Unicarta waits for a second online player and starts automatically',()=>{
  const room=wonRoom();
  room.members.get('b').disconnectedUntil=9000;
  advanceStitch(room,5100);
  assert.equal(room.stitch.phase,'waiting');
  room.members.get('b').disconnectedUntil=null;
  assert.equal(advanceStitch(room,6000),true);
  assert.ok(room.stitch.matchCode);
});
