import {test} from 'node:test';
import assert from 'node:assert/strict';

const base=process.env.KARAOKE_TEST_URL;
function member(code,resume) {
 const ws=new WebSocket(base.replace(/^http/,'ws')+'/live'+(code?'?sala='+code:''));
 const messages=[];
 ws.addEventListener('message',event=>messages.push(JSON.parse(event.data)));
 ws.addEventListener('open',()=>ws.send(JSON.stringify(resume?{type:'resume',id:resume.id,token:resume.token}:code?{type:'join',name:'Invitado local',code}:{type:'create',name:'Anfitrión local',mode:'karaoke',visibility:'public'})));
 const send=(type,values={})=>ws.send(JSON.stringify({type,...values}));
 async function wait(predicate,after=0) {
  for(let i=0;i<150;i++) {const found=messages.slice(after).find(predicate);if(found)return found;await new Promise(r=>setTimeout(r,20));}
  throw new Error('No llegó el mensaje esperado: '+JSON.stringify(messages.slice(-5).map(m=>({type:m.type,key:m.current?.key,volume:m.volume,shared:m.sharedVideoControls,message:m.message,queue:m.queue?.length}))));
 }
 return {ws,messages,send,wait};
}

test('Cloudflare runtime: video upload/range and shared permissions with two real room members', {skip:!base}, async()=>{
 const host=member();let guest,welcome;
 try {
  welcome=await host.wait(m=>m.type==='welcome');
  const bytes=new Uint8Array(1048576);bytes.set([0,0,0,20,102,116,121,112,105,115,111,109]);
  const url=base+'/api/juegos/video?sala='+welcome.code;
  async function upload() {
   const response=await fetch(url+'&name=archivo.mp4',{method:'POST',headers:{Origin:base,'X-Room-Token':welcome.token,'Content-Type':'video/mp4'},body:bytes});
   assert.equal(response.status,200);return response.json();
  }
  const first=await upload();await upload();
  const range=await fetch(url+'&video='+encodeURIComponent(first.id)+'&token='+welcome.token,{headers:{Range:'bytes=65530-65540'}});
  assert.equal(range.status,206);assert.equal(range.headers.get('content-range'),'bytes 65530-65540/1048576');
  assert.equal((await range.arrayBuffer()).byteLength,11);
  guest=member(welcome.code);await guest.wait(m=>m.type==='welcome');
  let state=await host.wait(m=>m.type==='state'&&m.members.length===2);
  const originalKey=state.current.key;
  guest.send('karaoke-controls',{shared:true});
  guest.send('karaoke-volume',{value:33});
  guest.send('skip',{key:originalKey});
  guest.send('clock',{sent:123});await guest.wait(m=>m.type==='clock'&&m.sent===123);
  let mark=host.messages.length;
  host.send('karaoke-controls',{shared:true});
  state=await host.wait(m=>m.type==='state'&&m.sharedVideoControls===true,mark);
  assert.equal(state.volume,100);assert.equal(state.current.key,originalKey);
  mark=host.messages.length;guest.send('karaoke-volume',{value:44});
  await host.wait(m=>m.type==='state'&&m.volume===44,mark);
  mark=host.messages.length;guest.send('playback',{key:originalKey,position:99,playing:false});
  guest.send('clock',{sent:456});await guest.wait(m=>m.type==='clock'&&m.sent===456);
  guest.send('skip',{key:originalKey});
  state=await host.wait(m=>m.type==='state'&&m.current?.key!==originalKey,mark);
  assert.equal(state.playback.playing,true);assert.equal(state.playback.position,0);
  mark=host.messages.length;host.send('karaoke-controls',{shared:false});
  state=await host.wait(m=>m.type==='state'&&m.sharedVideoControls===false,mark);
  guest.send('karaoke-volume',{value:3});guest.send('skip',{key:state.current.key});
  guest.send('clock',{sent:789});await guest.wait(m=>m.type==='clock'&&m.sent===789);
  mark=host.messages.length;host.send('karaoke-controls',{shared:false});
  const final=await host.wait(m=>m.type==='state',mark);
  assert.equal(final.volume,44);assert.equal(final.current.key,state.current.key);
 } catch(error) { console.error(error); throw error; } finally {
  if(welcome)await fetch(base+'/api/juegos/salas?sala='+welcome.code,{method:'DELETE',headers:{Origin:base,'X-Room-Token':welcome.token}}).catch(()=>{});
  host.ws.close();guest?.ws.close();
 }
});

test('Karaoke local admite 20 conexiones desde la misma red y conserva el asiento al volver',
 {skip:!base || !['localhost','127.0.0.1'].includes(new URL(base).hostname)},async()=>{
  const host=member(), connections=[host];
  let room;
  try {
    room=await host.wait(m=>m.type==='welcome');
    for(let i=1;i<20;i++) connections.push(member(room.code));
    const welcomes=await Promise.all(connections.map(c=>c.wait(m=>m.type==='welcome')));
    await host.wait(m=>m.type==='state' && m.members.length===20);
    connections[1].ws.close();
    const back=member(room.code,welcomes[1]);
    connections.push(back);
    assert.equal((await back.wait(m=>m.type==='welcome')).id,welcomes[1].id);
    await back.wait(m=>m.type==='state' && m.members.length===20 && m.members.every(p=>p.online));
  } finally {
    if(room) await fetch(base+'/api/juegos/salas?sala='+room.code,{method:'DELETE',headers:{Origin:base,'X-Room-Token':room.token}}).catch(()=>{});
    for(const c of connections) c.ws.close();
  }
});
