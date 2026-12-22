import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBingo,bingoCard,bingoInput,bingoView,advanceBingo,validPattern,canBingo,classicLines,joinBingo} from '../src/bingo.js';
import {roomSummary,roomCapacity,games} from '../src/game-rooms.js';
function fixture(count=3){
 const members=new Map(Array.from({length:count},(_,i)=>['p'+i,{id:'p'+i,name:'Persona '+i}]));
 const room={code:'example-room',host:'p0',originalHost:'p0',members,queue:[],current:null,bingo:createBingo()};
 const errors=[];
 const input=(id,type,values={},now=100)=>bingoInput(room,members.get(id),{type,round:room.bingo.round,...values},now,error=>errors.push(error));
 return {room,input,errors};
}

test('75-ball cards have column ranges, one free center, no repeated numbers and unique distribution',()=>{
 for(let attempt=0;attempt<100;attempt++){
  const card=bingoCard();assert.equal(card.length,25);assert.equal(card[12],0);
  assert.equal(new Set(card.filter(Boolean)).size,24);
  card.forEach((n,i)=>{if(i!==12)assert.ok(n>=(i%5)*15+1&&n<=(i%5+1)*15);});
 }
 const {room,input}=fixture(20);input('p0','bingo-start');
 assert.equal(new Set(Object.values(room.bingo.cards).map(c=>c.card.join(','))).size,20);
 assert.equal(roomCapacity(room),20);assert.ok(games.has('bingo'));
});

test('only host sets a valid pattern before starting; at least two participants are needed',()=>{
 const {room,input}=fixture();input('p1','bingo-pattern',{pattern:[0,4,20,24]});assert.deepEqual(room.bingo.pattern,[0,1,2,3,4]);
 for(const pattern of [[],[12],[0,0],[0,25],[true],null])assert.equal(validPattern(pattern),false);
 input('p0','bingo-pattern',{pattern:[0,4,20,24]});assert.deepEqual(room.bingo.pattern,[0,4,20,24]);
 input('p1','bingo-start');assert.equal(room.bingo.phase,'waiting');
 input('p0','bingo-start');input('p0','bingo-pattern',{pattern:[1]});assert.deepEqual(room.bingo.pattern,[0,4,20,24]);
 const solo=fixture(1);solo.input('p0','bingo-start');assert.equal(solo.room.bingo.phase,'waiting');
});

test('manual extraction keeps the next ball secret until its animation ends and never repeats',()=>{
 const {room,input}=fixture();input('p0','bingo-start');
 input('p1','bingo-draw');assert.equal(room.bingo.deadline,null);
 let now=100;
 for(let i=0;i<75;i++){
  input('p0','bingo-draw',{},now);
  assert.equal(room.bingo.called.length,i);assert.equal(room.bingo.deck.length,74-i);
  const view=bingoView(room,'p1');assert.equal(view.drawing,true);assert.equal('pending' in view,false);assert.equal('deck' in view,false);
  input('p0','bingo-draw',{},now);assert.equal(room.bingo.deck.length,74-i);
  advanceBingo(room,now+1799);assert.equal(room.bingo.called.length,i);
  now+=1800;advanceBingo(room,now);assert.equal(room.bingo.called.length,i+1);
 }
 assert.equal(new Set(room.bingo.called).size,75);assert.equal(room.bingo.deadline,null);
 input('p0','bingo-draw',{},now);assert.equal(room.bingo.called.length,75);
});

test('private manual marks cannot include uncalled numbers and do not change another card',()=>{
 const {room,input,errors}=fixture();input('p0','bingo-start');
 const number=room.bingo.cards.p1.card[0];input('p1','bingo-mark',{cell:0});assert.ok(errors.length);
 room.bingo.called=[number];input('p1','bingo-mark',{cell:0});
 assert.deepEqual(room.bingo.cards.p1.marks,[12,0]);assert.deepEqual(room.bingo.cards.p2.marks,[12]);
 const view=bingoView(room,'p2');assert.deepEqual(view.card,room.bingo.cards.p2.card);assert.equal('cards' in view,false);
 assert.equal('deck' in view,false);assert.equal('p1' in view,false);
 input('p1','bingo-mark',{cell:0});assert.deepEqual(room.bingo.cards.p1.marks,[12]);
 input('p1','bingo-mark',{cell:12});assert.deepEqual(room.bingo.cards.p1.marks,[12]);
});

test('Bingo requires every pattern cell marked and called, and the first valid claim wins',()=>{
 const {room,input}=fixture();input('p0','bingo-pattern',{pattern:[0]});input('p0','bingo-start');
 input('p1','bingo-claim');assert.equal(room.bingo.phase,'playing');
 room.bingo.called=[room.bingo.cards.p1.card[0],room.bingo.cards.p2.card[0]];
 input('p1','bingo-mark',{cell:0});input('p2','bingo-mark',{cell:0});
 assert.equal(canBingo(room.bingo,'p1'),true);assert.equal(bingoView(room,'p1').canClaim,true);
 input('p2','bingo-claim');input('p1','bingo-claim');assert.equal(room.bingo.winner.id,'p2');assert.equal(room.bingo.phase,'finished');
});

test('full card and custom patterns honor the free center; forged marks without draws do not win',()=>{
 const {room,input}=fixture();input('p0','bingo-pattern',{pattern:Array.from({length:25},(_,i)=>i)});input('p0','bingo-start');
 room.bingo.cards.p1.marks=Array.from({length:25},(_,i)=>i);
 assert.equal(canBingo(room.bingo,'p1'),false);room.bingo.called=Array.from({length:75},(_,i)=>i+1);
 assert.equal(canBingo(room.bingo,'p1'),true);input('p1','bingo-claim');assert.equal(room.bingo.winner.id,'p1');
});

test('stored state restores cards and marks, new rounds invalidate old messages and ongoing rounds stay joinable',()=>{
 const {room,input}=fixture();room.bingo.totalRounds=2;assert.equal(roomSummary(room).mode,'bingo');assert.equal(roomSummary(room).available,true);
 input('p0','bingo-start');assert.equal(roomSummary(room).available,true);
 room.bingo.called=[room.bingo.cards.p1.card[0]];input('p1','bingo-mark',{cell:0});
 const restored=structuredClone(room);assert.deepEqual(bingoView(restored,'p1').marks,[12,0]);
 const old=room.bingo.round;room.bingo.phase='finished';input('p1','bingo-reset');assert.equal(room.bingo.round,old);
 input('p0','bingo-reset');assert.notEqual(room.bingo.round,old);assert.equal(room.bingo.phase,'waiting');
 input('p0','bingo-start',{round:old});assert.equal(room.bingo.phase,'waiting');
 assert.equal(Object.keys(room.bingo.cards).length,0);
});

test('host configures bounded rounds and fixed prize before first round only',()=>{
 const {room,input,errors}=fixture();
 input('p1','bingo-settings',{totalRounds:3,prize:5000});assert.equal(room.bingo.totalRounds,1);
 for(const [totalRounds,prize] of [[0,1000],[21,1000],[2,-1],[2,1000001],[2,1.5],[2,'1000']]) input('p0','bingo-settings',{totalRounds,prize});
 assert.equal(errors.length,6);
 input('p0','bingo-settings',{totalRounds:3,prize:5000});assert.equal(room.bingo.totalRounds,3);assert.equal(room.bingo.prize,5000);
 input('p0','bingo-start');input('p0','bingo-settings',{totalRounds:4,prize:999});assert.equal(room.bingo.prize,5000);
});

test('winner reveals only their card and retains verified marks; next round preserves settings and stops at the limit',()=>{
 const {room,input}=fixture();room.bingo.totalRounds=2;room.bingo.prize=2500;
 const firstCode=room.bingo.matchCode;
 input('p0','bingo-pattern',{pattern:[0,4]});input('p0','bingo-start');
 const privateView=bingoView(room,'p2');assert.equal(privateView.winner,null);
 room.bingo.called=[room.bingo.cards.p1.card[0],room.bingo.cards.p1.card[4]];
 input('p1','bingo-mark',{cell:0});input('p1','bingo-mark',{cell:4});input('p1','bingo-claim');
 const view=bingoView(room,'p2');assert.deepEqual(view.winner.card,room.bingo.cards.p1.card);assert.deepEqual(view.winner.marks,[12,0,4]);assert.equal('result' in view,false);
 input('p2','bingo-claim');assert.equal(room.bingo.winner.id,'p1');
 input('p1','bingo-next');assert.equal(room.bingo.roundIndex,1);
 const oldRound=room.bingo.round;input('p0','bingo-next');
 assert.equal(room.bingo.roundIndex,2);assert.equal(room.bingo.prize,2500);assert.equal(room.bingo.totalRounds,2);assert.notEqual(room.bingo.matchCode,firstCode);assert.notEqual(room.bingo.round,oldRound);assert.deepEqual(room.bingo.cards,{});
 input('p0','bingo-settings',{totalRounds:20,prize:1000000});assert.equal(room.bingo.prize,2500);
 input('p0','bingo-pattern',{pattern:[24]});assert.deepEqual(room.bingo.pattern,[24]);
 room.bingo.phase='finished';input('p0','bingo-next');assert.equal(room.bingo.phase,'finished');assert.equal(room.bingo.roundIndex,2);
});

test('two closest cards are ranked by uncalled pattern numbers, ignoring manual marks and the free center',()=>{
 const {room,input}=fixture(4);input('p0','bingo-pattern',{pattern:[0,1,12]});input('p0','bingo-start');
 for(let i=0;i<4;i++){room.bingo.cards['p'+i].card[0]=1+i;room.bingo.cards['p'+i].card[1]=16+i;}
 room.bingo.called=[1,16,2,17,3];
 // Another player has all the necessary draws, but did not mark or claim first.
 assert.deepEqual(bingoView(room,'p1').nearby,[]);
 input('p0','bingo-mark',{cell:0});input('p0','bingo-mark',{cell:1});input('p0','bingo-claim');
 const nearby=bingoView(room,'p3').nearby;
 assert.deepEqual(nearby.map(p=>[p.id,p.missing,p.matched,p.tied]),[['p1',0,2,false],['p2',1,1,false]]);
 assert.equal(nearby.some(p=>p.id==='p0'),false);assert.equal(nearby.length,2);
 assert.equal('discordId' in nearby[0],false);assert.equal('marks' in nearby[0],false);
 assert.deepEqual(room.bingo.cards.p1.marks,[12]);
 const saved=structuredClone(nearby);room.bingo.cards.p1.card[0]=99;assert.deepEqual(bingoView(room,'p2').nearby,saved);
 assert.equal(room.bingo.result.filter(p=>p.score===1).length,1);
});

test('tied closest cards are labelled as ties, captured with names and reset on the next round',()=>{
 const {room,input}=fixture(4);room.bingo.totalRounds=2;
 input('p0','bingo-pattern',{pattern:[0]});input('p0','bingo-start');
 for(let i=0;i<4;i++)room.bingo.cards['p'+i].card[0]=1+i;
 // Retain identity for a participant who left before the winning claim.
 room.members.delete('p1');room.bingo.called=[1];input('p0','bingo-mark',{cell:0});input('p0','bingo-claim');
 const nearby=room.bingo.nearby;assert.equal(nearby.length,2);assert.ok(nearby.every(p=>p.tied));assert.equal(nearby[0].name,'Persona 1');
 const restored=structuredClone(room);assert.deepEqual(bingoView(restored,'p2').nearby,nearby);
 input('p0','bingo-next');assert.deepEqual(bingoView(room,'p2').nearby,[]);assert.deepEqual(room.bingo.nearby,[]);
});

test('a two-player round reveals only its single runner-up and never exposes other cards during play',()=>{
 const {room,input}=fixture(2);input('p0','bingo-pattern',{pattern:[0]});input('p0','bingo-start');
 room.bingo.nearby=[{card:['private-sentinel']}];assert.deepEqual(bingoView(room,'p0').nearby,[]);
 room.bingo.called=[room.bingo.cards.p0.card[0]];input('p0','bingo-mark',{cell:0});input('p0','bingo-claim');
 assert.equal(bingoView(room,'p0').nearby.length,1);assert.equal(bingoView(room,'p0').nearby[0].id,'p1');
});


test('classic mode accepts all five rows, five columns and both diagonals, with a free center',()=>{
 assert.equal(classicLines.length,12);
 for(const line of classicLines){
  const {room,input}=fixture(2);input('p0','bingo-mode',{mode:'classic'});input('p0','bingo-start');
  const ticket=room.bingo.cards.p1;room.bingo.called=line.filter(i=>i!==12).map(i=>ticket.card[i]);
  for(const cell of line.filter(i=>i!==12))input('p1','bingo-mark',{cell});
  assert.equal(canBingo(room.bingo,'p1'),true);input('p1','bingo-claim');
  assert.deepEqual(room.bingo.winner.pattern,line);assert.equal(room.bingo.winner.id,'p1');assert.equal(room.bingo.phase,'finished');
 }
});

test('classic mode still requires real draws, manual marks and a complete straight line',()=>{
 const {room,input,errors}=fixture(2);input('p0','bingo-mode',{mode:'classic'});input('p0','bingo-start');
 const ticket=room.bingo.cards.p1,diag=[0,6,12,18,24];
 ticket.marks=[...diag];assert.equal(canBingo(room.bingo,'p1'),false);
 room.bingo.called=diag.filter(i=>i!==12).map(i=>ticket.card[i]);ticket.marks=[12];assert.equal(canBingo(room.bingo,'p1'),false);
 input('p1','bingo-claim');assert.equal(room.bingo.winner,null);assert.equal(errors.length,1);
 for(const cell of [0,2,6,17]){if(!room.bingo.called.includes(ticket.card[cell]))room.bingo.called.push(ticket.card[cell]);}
 ticket.marks=[12,0,2,6,17];assert.equal(canBingo(room.bingo,'p1'),false);
 ticket.marks=[...diag];assert.equal(canBingo(room.bingo,'p1'),true);
});

test('only the host changes modes before a round, and classic mode survives restore and next round',()=>{
 const {room,input,errors}=fixture(2);room.bingo.totalRounds=2;
 input('p1','bingo-mode',{mode:'classic'});assert.equal(room.bingo.mode,'pattern');
 input('p0','bingo-mode',{mode:'unknown'});assert.equal(errors.length,1);
 input('p0','bingo-mode',{mode:'classic'});input('p0','bingo-pattern',{pattern:[24]});assert.deepEqual(room.bingo.pattern,[0,1,2,3,4]);
 input('p0','bingo-start');input('p0','bingo-mode',{mode:'pattern'});assert.equal(room.bingo.mode,'classic');
 assert.equal(bingoView(structuredClone(room),'p1').mode,'classic');
 const line=[0,5,10,15,20];room.bingo.called=line.map(i=>room.bingo.cards.p1.card[i]);for(const cell of line)input('p1','bingo-mark',{cell});input('p1','bingo-claim');
 input('p0','bingo-next');assert.equal(room.bingo.mode,'classic');assert.equal(room.bingo.roundIndex,2);
 input('p0','bingo-mode',{mode:'pattern'});input('p0','bingo-pattern',{pattern:[24]});assert.equal(room.bingo.mode,'pattern');assert.deepEqual(room.bingo.pattern,[24]);
});

test('classic nearest cards each highlight their own best line, without revealing them during play',()=>{
 const {room,input}=fixture(3);input('p0','bingo-mode',{mode:'classic'});input('p0','bingo-start');
 for(let player=0;player<3;player++)room.bingo.cards['p'+player].card=Array.from({length:25},(_,i)=>i===12?0:player*25+i+1);
 room.bingo.called=[1,2,3,4,5,26,32,44,51,56,61];
 assert.deepEqual(bingoView(room,'p1').nearby,[]);assert.deepEqual(bingoView(room,'p1').targetPattern,[0,6,12,18,24]);
 for(const cell of [0,1,2,3,4])input('p0','bingo-mark',{cell});input('p0','bingo-claim');
 const nearby=bingoView(room,'p2').nearby;
 assert.deepEqual(nearby.map(p=>[p.id,p.missing,p.matched]),[['p1',1,3],['p2',2,3]]);
 assert.deepEqual(nearby[0].pattern,[0,6,12,18,24]);assert.deepEqual(nearby[1].pattern,[0,5,10,15,20]);
 assert.deepEqual(room.bingo.winner.pattern,[0,1,2,3,4]);
});

test('only host can select an actual collectible, with no simultaneous cash award',()=>{
 const {room,input,errors}=fixture();
 room.bingoItems=[{id:'atelier-001',name:'Fresita'}];
 const settings={totalRounds:2,prize:0,itemId:'atelier-001'};
 input('p1','bingo-settings',settings);
 assert.equal(room.bingo.prizeItem,null);
 input('p0','bingo-settings',{...settings,prize:30});
 input('p0','bingo-settings',{...settings,itemId:'unknown'});
 assert.equal(errors.length,2);
 input('p0','bingo-settings',{...settings,name:'forged'});
 assert.equal(bingoView(room,'p1').prizeItem.name,'Fresita');
 assert.equal(bingoView(room,'p1').items,undefined);
 room.bingo.phase='finished';
 input('p0','bingo-next');
 assert.equal(room.bingo.prizeItem.id,'atelier-001');
 assert.equal(room.bingo.prize,0);
});

test('final summary retains each win after reconnect, including repeat winners and item prizes',()=>{
 for(const item of [null,'Peluche rosa']){
  const {room,input}=fixture();
  Object.assign(room.bingo,{totalRounds:3,prize:item?0:5000,prizeItem:item?{id:'toy',name:item}:null});
  const expected=[];
  for(const id of ['p1','p2','p1']){
   input('p0','bingo-start');
   assert.deepEqual(bingoView(room,id).winners,[]);
   const game=room.bingo;
   game.called=game.pattern.map(i=>game.cards[id].card[i]);
   game.cards[id].marks=[...game.pattern];
   input(id,'bingo-claim');
   expected.push({round:expected.length+1,name:room.members.get(id).name,item,buttons:item?0:5000});
   assert.deepEqual(bingoView(structuredClone(room),'p0').winners,expected.length===3?expected:[]);
   if(expected.length<3)input('p0','bingo-next');
  }
 }
});

test('mixed round schedule validates the entire list and pays the selected round',()=>{
 const {room,input,errors}=fixture();
 room.bingoItems=[{id:'channel',name:'Canal',special:true,voucher:true}];
 const prizes=[{prize:500},{prize:0,itemId:'channel'},{prize:9000}];
 for(const invalid of [prizes.slice(1),[...prizes.slice(0,2),{prize:0,itemId:'fake'}]]){
  input('p0','bingo-settings',{totalRounds:3,prizes:invalid});
  assert.equal(room.bingo.totalRounds,1);
 }
 assert.equal(errors.length,2);
 input('p0','bingo-settings',{totalRounds:3,prizes});
 assert.equal(bingoView(room,'p0').prizes.length,3);
 assert.equal(bingoView(room,'p1').prizes,undefined);
 for(const [i,entry] of prizes.entries()){
  input('p0','bingo-start');
  const game=room.bingo;
  assert.equal(game.prize,entry.prize);
  assert.equal(game.prizeItem?.id,entry.itemId);
  game.called=game.pattern.map(j=>game.cards.p1.card[j]);
  game.cards.p1.marks=[...game.pattern];
  input('p1','bingo-claim');
  if(i<2)input('p0','bingo-next');
 }
 assert.deepEqual(bingoView(room,'p1').winners.map(w=>w.item??w.buttons),[500,'Canal',9000]);
});

test('manual prizes cannot pay currency or items and survive into the previous and final results',()=>{
 const {room,input,errors}=fixture();
 room.bingoItems=[{id:'bear',name:'Oso'}];
 for(const row of [{customPrize:' '},{customPrize:'x'.repeat(101)},{customPrize:'Nitro',prize:2},{customPrize:'Nitro',itemId:'bear'}])
  input('p0','bingo-settings',{totalRounds:1,prizes:[{prize:0,...row}]});
 assert.equal(errors.length,4);
 input('p0','bingo-settings',{totalRounds:2,prizes:[{customPrize:' Nitro ',prize:0},{prize:500}]});
 assert.equal(room.bingo.customPrize,'Nitro');
 assert.equal(room.bingo.prize,0);
 assert.equal(room.bingo.prizeItem,null);
 for(let i=0;i<2;i++){
  input('p0','bingo-start');
  const game=room.bingo;
  game.called=game.pattern.map(j=>game.cards.p1.card[j]);
  game.cards.p1.marks=[...game.pattern];
  input('p1','bingo-claim');
  if(!i)input('p0','bingo-next');
 }
 const view=bingoView(room,'p1');
 assert.equal(view.customPrize,null);
 assert.equal(view.previous.item,'Nitro');
 assert.deepEqual(view.previous,view.winners[0]);
});

test('only the final verified claim starts the three-minute room countdown',()=>{
 const {room,input}=fixture();
 room.bingo.totalRounds=2;
 for(const now of [1000,5000]){
  input('p0','bingo-start');
  const game=room.bingo;
  game.called=game.pattern.map(i=>game.cards.p1.card[i]);
  game.cards.p1.marks=[...game.pattern];
  input('p1','bingo-claim',{},now);
  if(now===1000){
   assert.equal(bingoView(room,'p1').closesAt,null);
   input('p0','bingo-next');
  }
 }
 input('p1','bingo-claim',{},7000);
 assert.equal(bingoView(structuredClone(room),'p1',9000).closesAt,185000);
});


test('late ticket is unique, uses previous calls and never exposes the pending draw',()=>{
 const {room,input,errors}=fixture(2);input('p0','bingo-pattern',{pattern:[0]});input('p0','bingo-start');
 room.bingo.called=[4,19,34];room.bingo.last=34;input('p0','bingo-draw',{},100);
 const pending=room.bingo.pending,deadline=room.bingo.deadline,deck=[...room.bingo.deck];
 const member={id:'late',discordId:'333333333333333333',name:'Llegó después'};room.members.set(member.id,member);
 assert.equal(joinBingo(room,member),true);const view=bingoView(room,member.id);
 assert.equal(view.joinedMidRound,true);assert.equal(view.card.length,25);assert.equal(view.card[12],0);assert.deepEqual(view.marks,[12]);
 assert.equal(new Set(Object.values(room.bingo.cards).map(t=>t.card.join(','))).size,3);
 assert.deepEqual(view.called,[4,19,34]);assert.equal('pending' in view,false);assert.equal(room.bingo.pending,pending);assert.equal(room.bingo.deadline,deadline);assert.deepEqual(room.bingo.deck,deck);
 const number=view.card[0];room.bingo.called.push(number);input('late','bingo-mark',{cell:0},100);input('late','bingo-claim',{},100);
 assert.equal(room.bingo.winner.id,'late');assert.equal(errors.length,0);
});

test('offline participants receive a ticket on return, repeated joins retain it, and failed allocation is atomic',()=>{
 const {room,input}=fixture(2);room.members.set('offline',{id:'offline',name:'Offline',disconnectedUntil:1000});input('p0','bingo-start');
 const member=room.members.get('offline');assert.equal(room.bingo.cards.offline,undefined);member.disconnectedUntil=null;
 assert.equal(joinBingo(room,member),true);const saved=structuredClone(room.bingo.cards.offline);assert.equal(joinBingo(room,member),true);assert.deepEqual(room.bingo.cards.offline,saved);
 const other={id:'fresh',name:'Fresh'};const duplicate=bingoCard(()=>0);room.bingo.cards.block={card:duplicate,marks:[12]};
 const keys=Object.keys(room.bingo.cards);assert.equal(joinBingo(room,other,()=>0),false);assert.deepEqual(Object.keys(room.bingo.cards),keys);
});

test('classic late entrants get a nearest line and no joining hint in the next round',()=>{
 const {room,input}=fixture(2);room.bingo.totalRounds=2;input('p0','bingo-mode',{mode:'classic'});input('p0','bingo-start');
 const member={id:'late',discordId:'333333333333333333',name:'Late'};room.members.set(member.id,member);joinBingo(room,member);
 room.bingo.called=[0,6,18,24].map(i=>room.bingo.cards.late.card[i]);let view=bingoView(room,'late');
 assert.deepEqual(view.targetPattern,[0,6,12,18,24]);assert.equal(view.canClaim,false);
 for(const cell of [0,6,18,24])input('late','bingo-mark',{cell});input('late','bingo-claim');input('p0','bingo-next');input('p0','bingo-start');
 view=bingoView(room,'late');assert.equal(view.joinedMidRound,false);assert.equal(view.card.length,25);
});

test('winner payout remains valid if participant turnover creates more than twenty historical tickets',()=>{
 const {room,input}=fixture(2);room.members.get('p0').discordId='100000000000000000';room.members.get('p1').discordId='100000000000000001';
 input('p0','bingo-pattern',{pattern:[0]});input('p0','bingo-start');let winner;
 for(let i=0;i<22;i++){
  const member={id:'late'+i,discordId:String(200000000000000000n+BigInt(i)),name:'Late '+i};room.members.set(member.id,member);joinBingo(room,member);
  if(i<21)room.members.delete(member.id);else winner=member;
 }
 room.bingo.called=[room.bingo.cards[winner.id].card[0]];input(winner.id,'bingo-mark',{cell:0});input(winner.id,'bingo-claim');
 assert.equal(room.bingo.result.length,20);assert.equal(room.bingo.result.filter(p=>p.score===1).length,1);
 assert.equal(room.bingo.result.find(p=>p.score===1).discordId,winner.discordId);
 assert.equal(new Set(room.bingo.result.map(p=>p.discordId)).size,20);
});
