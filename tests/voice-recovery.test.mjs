import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function audio(self='a') {
 const text=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const code=text.slice(text.indexOf('const pendingAudioSignals ='),text.indexOf('function reportAudioError('));
 const timers=new Map(), signals=[], errors=[], peers=new Map();let timer=0, now=100000;
 const nodes={'retry-voices':{}};
 class PC {
  constructor(){this.connectionState='new';this.iceConnectionState='new';this.signalingState='stable';this.transceivers=[];this.candidates=[];}
  addTransceiver(){const t={sender:{replaceTrack:async()=>{}},direction:'sendrecv'};this.transceivers.push(t);return t;}
  getTransceivers(){return this.transceivers;}
  async createOffer(){return {type:'offer',sdp:'offer'};}
  async createAnswer(){return {type:'answer',sdp:'answer'};}
  async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable';}
  async setRemoteDescription(d){this.remoteDescription=d;if(d.type==='offer'){this.signalingState='have-remote-offer';if(!this.transceivers.length)this.addTransceiver();}else this.signalingState='stable';}
  async addIceCandidate(c){this.candidates.push(c);}
  close(){this.connectionState=this.signalingState='closed';}
 }
 const c={self,peers,microphone:null,iceServers:[],Date:{now:()=>now},Promise,
  RTCPeerConnection:PC,window:{addEventListener(){},RTCPeerConnection:PC},
  document:{createElement:()=>({remove(){},play:async()=>{}}),body:{append(){}}},
  $:id=>nodes[id],send:(type,data)=>signals.push({type,...data}),refreshAudioStatus(){},reportAudioError:e=>errors.push(e),
  setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id)};
 runInNewContext(code,c);
 return {c,peers,timers,signals,errors,tick:()=>{now+=2000;}};
}

test('failed pair is rebuilt with a new epoch and stops after bounded retries',async()=>{
 const {c,peers,timers,signals}=audio();let peer=c.connectPeer('b',0);await peer.tasks;
 for(let i=0;i<3;i++){
  const previous=peers.get('b');previous.pc.connectionState='failed';c.recoverPeer('b',previous);
  timers.get(previous.retry)();peer=peers.get('b');await peer.tasks;
  assert.notEqual(peer,previous);assert.equal(previous.pc.connectionState,'closed');assert.equal(peer.epoch,i+1);
 }
 peer.pc.connectionState='failed';c.recoverPeer('b',peer);timers.get(peer.retry)();
 assert.equal(peer.exhausted,true);assert.equal(signals.filter(s=>s.data.reset).length,3);
 c.retryVoices();await peers.get('b').tasks;
 assert.notEqual(peers.get('b'),peer);assert.equal(peers.get('b').attempts,0);
});

test('remote automatic restart requests cannot reset the attempt limit indefinitely',async()=>{
 const {c,peers,signals,tick}=audio();c.connectPeer('b',0);await peers.get('b').tasks;
 for(let i=0;i<8;i++){tick();c.handleSignal('b',{restart:true});await peers.get('b').tasks;}
 assert.equal(signals.filter(s=>s.data.reset).length,3);
 assert.equal(peers.get('b').exhausted,true);
 c.handleSignal('b',{restart:true,manual:true});await peers.get('b').tasks;
 assert.equal(peers.get('b').exhausted,false);
});

test('only the designated offerer resets and candidates from old connections are ignored',async()=>{
 const {c,peers}=audio('b');const old=c.connectPeer('a',0);
 c.handleSignal('a',{reset:1,attempts:1});const peer=peers.get('a');
 assert.notEqual(peer,old);assert.equal(peer.epoch,1);
 c.handleSignal('a',{candidate:{candidate:'stale'},epoch:0});await peer.tasks;
 assert.equal(peer.candidates.length,0);
 c.handleSignal('a',{description:{type:'offer',sdp:'new'},epoch:1});await peer.tasks;
 c.handleSignal('a',{candidate:{candidate:'current'},epoch:1});await peer.tasks;
 assert.equal(peer.pc.candidates.length,1);
 const owner=audio('a');owner.c.connectPeer('b',0);owner.c.handleSignal('b',{reset:1});
 assert.equal(owner.peers.get('b').epoch,0);
});

test('offers arriving before the room state are buffered and processed after creating the peer',async()=>{
 const {c,peers}=audio('b');
 c.handleSignal('a',{description:{type:'offer',sdp:'early'},epoch:0});
 c.state={members:[{id:'a',generation:0,online:true},{id:'b',generation:0,online:true}]};
 c.syncPeers();await peers.get('a').tasks;
 assert.equal(peers.get('a').pc.remoteDescription.sdp,'early');
 assert.equal(peers.get('a').pc.localDescription.type,'answer');
});

test('failed connections use TURN relay only when a TURN service is actually configured',async()=>{
 const {c,peers,timers}=audio();c.iceServers=[{urls:['turn:relay.example:3478','turns:relay.example:443'],username:'test',credential:'test'}];
 const original=c.RTCPeerConnection;
 c.RTCPeerConnection=class extends original {constructor(config){super();this.config=config;}};
 let peer=c.connectPeer('b',0);await peer.tasks;assert.equal(peer.pc.config.iceTransportPolicy,'all');
 peer.pc.connectionState='failed';c.recoverPeer('b',peer);timers.get(peer.retry)();peer=peers.get('b');await peer.tasks;
 assert.equal(peer.pc.config.iceTransportPolicy,'relay');
 const noTurn=audio();noTurn.c.iceServers=[{urls:'stun:stun.example:3478'}];
 const pc=noTurn.c.RTCPeerConnection;noTurn.c.RTCPeerConnection=class extends pc{constructor(config){super();this.config=config;}};
 assert.equal(noTurn.c.connectPeer('b',0,1).pc.config.iceTransportPolicy,'all');
});

test('voice encoding is bounded per connection and unsupported tuning does not block negotiation',async()=>{
 const {c}=audio();let saved;
 const peer={sender:{getParameters:()=>({encodings:[{}]}),setParameters:async p=>{saved=p;}}};
 await c.tuneVoiceSender(peer);assert.equal(saved.encodings[0].maxBitrate,48000);
 peer.sender.setParameters=async()=>{throw new Error('Unsupported')};await c.tuneVoiceSender(peer);
});

test('temporary TURN failures retry three times, recover and ignore old sockets',()=>{
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const start=source.indexOf("if (msg.type === 'ice-servers')");
  const block=source.slice(start,source.indexOf("if (msg.type === 'clock')",start));
  const connection={}, sent=[], notices=[];
  let timer, retries=0;
  const client={connection,socket:connection,peers:new Map(),turnFailures:0,turnTimer:null,iceServers:[],
    relayConfigured:()=>client.iceServers.length>0,retryVoices:()=>retries++,refreshAudioStatus(){},
    notice:text=>notices.push(text),send:type=>sent.push(type),clearTimeout:()=>{timer=null;},
    setTimeout:(fn,ms)=>{timer={fn,ms};return timer;}};
  function receive(data){
    client.msg={type:'ice-servers',iceServers:[],...data};
    runInNewContext(block,client);
  }
  for(const delay of [65000,130000,260000]){
    receive({turnError:true});
    assert.equal(timer.ms,delay);
    timer.fn();
  }
  receive({turnError:true});
  assert.equal(timer,null);
  assert.equal(notices.length,2);
  assert.deepEqual(sent,Array(3).fill('ice-refresh'));
  receive({iceServers:[{urls:'turn:relay.example:3478'}],expiresAt:Date.now()+21600000});
  assert.equal(retries,1);
  assert.equal(client.turnFailures,0);
  receive({turnError:true});
  client.socket={};
  timer.fn();
  assert.equal(sent.length,3);
});
