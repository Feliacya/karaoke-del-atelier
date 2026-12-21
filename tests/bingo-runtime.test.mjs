import {test} from 'node:test';
import assert from 'node:assert/strict';
const base=process.env.BINGO_AUTH_TEST_URL || process.env.BINGO_TEST_URL;
function client(code,resume,endpoint=base){
 const ws=new WebSocket(endpoint.replace(/^http/,'ws')+'/live'+(code?'?sala='+code:''));
 const messages=[];ws.onmessage=e=>messages.push(JSON.parse(e.data));
 ws.onopen=()=>ws.send(JSON.stringify(resume?{type:'resume',...resume}:code?{type:'join',code,name:'Invitado'}:{type:'create',mode:'bingo',name:'Anfitrión',visibility:'public'}));
 const send=(type,extra)=>ws.send(JSON.stringify({type,...extra}));
 async function wait(predicate,start=0){
  for(let i=0;i<300;i++){
   const result=messages.slice(start).find(predicate);if(result)return result;
   await new Promise(r=>setTimeout(r,20));
  }
  throw new Error('No llegó la actualización de Bingo');
 }
 return {ws,messages,send,wait};
}

test('Bingo runtime: private cards, server animation, round authorization and reconnect', {skip:!process.env.BINGO_AUTH_TEST_URL},async()=>{
 const host=client();let guest,resumed,welcome;
 try{
  welcome=await host.wait(m=>m.type==='welcome');assert.equal(welcome.mode,'bingo');
  guest=client(welcome.code);const own=await guest.wait(m=>m.type==='welcome');
  const initial=await host.wait(m=>m.type==='bingo-state'&&m.host);
  host.send('bingo-pattern',{round:initial.round,pattern:[0,4,20,24]});
  await guest.wait(m=>m.type==='bingo-state'&&m.pattern.length===4);
  host.send('bingo-start',{round:initial.round});
  const h=await host.wait(m=>m.type==='bingo-state'&&m.phase==='playing');
  const g=await guest.wait(m=>m.type==='bingo-state'&&m.phase==='playing');
  assert.equal(h.card.length,25);assert.equal(g.card.length,25);assert.notDeepEqual(h.card,g.card);
  for(const c of [host,guest]){
   for(const m of c.messages.filter(m=>m.type==='state')){
    assert.equal(m.bingo,true);assert.equal('cards' in m,false);assert.equal('deck' in m,false);
   }
   for(const m of c.messages.filter(m=>m.type==='bingo-state')){
    assert.equal('cards' in m,false);assert.equal('deck' in m,false);assert.equal('pending' in m,false);
   }
  }
  guest.send('bingo-claim',{round:g.round});await guest.wait(m=>m.type==='error');
  let mark=host.messages.length;
  host.send('bingo-draw',{round:h.round});host.send('bingo-draw',{round:h.round});
  const drawing=await host.wait(m=>m.type==='bingo-state'&&m.drawing,mark);assert.equal(drawing.called.length,0);
  const revealed=await host.wait(m=>m.type==='bingo-state'&&m.called.length===1,mark);
  await guest.wait(m=>m.type==='bingo-state'&&m.last===revealed.last);
  assert.equal(revealed.drawing,false);
  const cell=g.card.indexOf(revealed.last);
  let marks=[12];
  if(cell>=0){guest.send('bingo-mark',{round:g.round,cell});const marked=await guest.wait(m=>m.type==='bingo-state'&&m.marks.includes(cell));marks=marked.marks;}
  guest.ws.close();
  resumed=client(welcome.code,{id:own.id,token:own.token});
  const restored=await resumed.wait(m=>m.type==='bingo-state'&&m.phase==='playing');
  assert.deepEqual(restored.card,g.card);assert.deepEqual(restored.marks,marks);
  assert.equal(restored.called.length,1);
 }finally{
  if(welcome)await fetch(base+'/api/juegos/salas?sala='+welcome.code,{method:'DELETE',headers:{Origin:base,'X-Room-Token':welcome.token}}).catch(()=>{});
  host.ws.close();guest?.ws.close();resumed?.ws.close();
 }
});

// Guest-mode local runtime deliberately has no permission bypass for Bingo.
test('Bingo runtime rejects direct creation without a Plushmaker identity', {skip:!process.env.BINGO_TEST_URL},async()=>{
 const host=client(undefined,undefined,process.env.BINGO_TEST_URL);
 try{const error=await host.wait(m=>m.type==='error');assert.match(error.message,/Solo los Plushmakers/);assert.equal(host.messages.some(m=>m.type==='welcome'),false);}
 finally{host.ws.close();}
});
