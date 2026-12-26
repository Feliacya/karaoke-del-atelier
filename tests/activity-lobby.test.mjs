import test from 'node:test';
import assert from 'node:assert/strict';
import {availableRooms,gameRooms,roomAction,invitationCode} from '../src/activity-lobby.js';
import {roomMode} from '../src/game-rooms.js';

test('the lobby only lists matching public games, including ongoing rounds',()=>{
  const rooms=['top','drawing','stitch','bingo','thinkie'].map(key=>({mode:roomMode({[key]:{}}),available:false}));
  for (const mode of ['tops','draw','stitch','bingo','thinkie']) {
    assert.deepEqual(gameRooms([...rooms,{mode,visibility:'private'}],mode),[{mode,available:false}]);
  }
  assert.deepEqual(gameRooms([{mode:'karaoke'}],'karaoke'),[{mode:'karaoke'}]);
});
test('reserved players can rejoin even if a round is full',()=>{
  const full={available:false,count:10,capacity:10};
  assert.deepEqual(roomAction(full),{label:'Llena',disabled:true});
  assert.deepEqual(roomAction({...full,canReturn:true}),{label:'Volver',disabled:false});
  assert.deepEqual(roomAction({...full,count:3}),{label:'En curso',disabled:true});
  assert.equal(roomAction({locked:true,available:true}).disabled,false);
});
test('private invitations require the correct site, game and code',()=>{
  const link='https://atelierdepeluches.com/juegos?sala=abcdefghijkl&modo=bingo';
  assert.equal(invitationCode(link,'bingo'),'abcdefghijkl');
  assert.throws(()=>invitationCode(link,'draw'));
  assert.throws(()=>invitationCode(link.replace('.com','.com.example.org'),'bingo'));
  assert.throws(()=>invitationCode(link.replace('abcd',''),'bingo'));
});

test('the home directory shows joinable public games and reserved seats only',()=>{
  const open={mode:'draw',available:true,visibility:'public'};
  const reserved={mode:'bingo',canReturn:true,available:false};
  assert.deepEqual(availableRooms([open,{...open,mode:'karaoke'},{...open,visibility:'private'},
    {...open,available:false},{...reserved,visibility:'friends'},reserved]),[open,{...open,mode:"karaoke"},reserved]);
});

import {singingTurn} from '../src/singing.js';
test('Discord singers queue once, yield and cancel independently of web karaoke',()=>{
  const room={singers:[]};
  assert.equal(singingTurn({},'a','sing'),false);
  for(const id of ['a','b','c','a']) singingTurn(room,id,'sing');
  assert.deepEqual(room.singers,['a','b','c']);
  singingTurn(room,'b','leave-song');
  singingTurn(room,'a','leave-song');
  assert.deepEqual(room.singers,['c']);
});
test('first singer starts the video and last singer pauses the common clock',()=>{
  const room={singers:[],current:{key:'song'},playback:{position:10,playing:false,at:0}};
  singingTurn(room,'a','sing');
  assert.equal(room.playback.playing,true);
  room.playback.at-=3000;
  singingTurn(room,'a','leave-song');
  assert.equal(room.playback.playing,false);
  assert.ok(room.playback.position>=13);
});
