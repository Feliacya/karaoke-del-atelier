import {mp4, webm} from './media/samples.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { karaokeVideo, videoRange, cleanKaraokeVideos } from '../src/karaoke-videos.js';

function setup(contest = false) {
  const values = new Map();
  let iteratorVersion = 0;
  const storage = { kv: { get: key => values.get(key), put: (key, val) => values.set(key, structuredClone(val)), delete: key => values.delete(key),
    list: ({prefix}) => {const version=++iteratorVersion;return {[Symbol.iterator]:function*(){for(const row of [...values].filter(([key])=>key.startsWith(prefix))){if(version!==iteratorVersion)throw new Error('kv.list iterator invalidated');yield row;}}};} } };
  const member = { id: 'member1', token: 'private-token', discordId: 'discord1', name: 'Persona' };
  const room = { code: 'room1', members: new Map([[member.id, member]]), queue: [], current: null };
  if (contest) room.contest = { phase: 'songs', songs: {} };
  storage.kv.put('room', room);
  function request(method = 'POST', bytes = mp4(), extras = {}) {
    const { query = '', headers = {}, ...other } = extras;
    return new Request('https://test/karaoke-video?sala=room1&name=Mi%20video.mp4' + query, { method,
      headers: { 'X-Game-Viewer': 'discord1', 'X-Room-Token': 'private-token', 'Content-Type': 'video/mp4', ...headers },
      ...(method === 'POST' ? { body: bytes } : {}), ...other });
  }
  return { storage, room, member, values, request };
}

test('video: upload, chunked storage and shared queue selection', async () => {
  const {storage, room, request} = setup();
  const bytes = mp4(150000);
  const response = await karaokeVideo(request('POST', bytes), storage, room, false);
  assert.equal(response.status, 200);
  const {id} = await response.json();
  const current = storage.kv.get('room');
  assert.equal(current.current.video, id);
  assert.equal(current.playback.playing, true);
  assert.equal(current.current.title, 'Mi video.mp4');
  assert.equal([...storage.kv.list({prefix:'video-chunk:'})].length, 3);
  const download = await karaokeVideo(request('GET', null, {query:'&video=' + id}), storage, current, false);
  assert.equal(download.status, 200);
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), bytes);
  const second = await karaokeVideo(request(), storage, current, false);
  assert.equal(second.status, 200);
  assert.equal(storage.kv.get('room').queue.length, 1);
});

test('video: byte ranges cross chunks and support end suffixes', async () => {
  const {storage, room, request} = setup();
  const bytes = mp4(150000); bytes[65536] = 77;
  const {id} = await (await karaokeVideo(request('POST', bytes), storage, room, false)).json();
  const partial = await karaokeVideo(request('GET', null, { query:'&video=' + id, headers:{Range:'bytes=65530-65540'} }), storage, storage.kv.get('room'), false);
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 65530-65540/150000');
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), bytes.slice(65530,65541));
  assert.deepEqual(videoRange('bytes=-10', 100), [90,99]);
  for (const range of ['bytes=100-', 'bytes=-0', 'bytes=3-2', 'bytes=0-2,4-6', 'other']) assert.equal(videoRange(range, 100), null);
});

test('video: non-members, stolen tokens, wrong formats and oversized files cannot upload', async () => {
  const {storage, room, request} = setup();
  for (const [req, guest, status] of [
    [request('POST', mp4(), {headers:{'X-Game-Viewer':'outsider'}}), false,403],
    [request('POST', mp4(), {headers:{'X-Room-Token':'stolen'}}), false,409],
    [request('POST', mp4(), {headers:{'X-Room-Token':'stolen'}}), true,403],
    [request('POST', new TextEncoder().encode('<html>')), false,400],
    [request('POST', mp4(), {headers:{'Content-Type':'text/html'}}), false,400],
    [request('POST', mp4(), {headers:{'Content-Length':String(51*1024*1024)}}), false,413]
  ]) assert.equal((await karaokeVideo(req, storage, room, guest)).status, status);
  assert.equal([...storage.kv.list({prefix:'video-meta:'})].length, 0);
  assert.equal([...storage.kv.list({prefix:'video-chunk:'})].length, 0);
});

test('video: guest playback requires its own room token and metadata survives restart', async () => {
  const {storage, room, request} = setup();
  const {id} = await (await karaokeVideo(request(), storage, room, true)).json();
  const restored = structuredClone(storage.kv.get('room'));
  const denied = await karaokeVideo(new Request('https://test/karaoke-video?video=' + id), storage, restored, true);
  assert.equal(denied.status,403);
  const allowed = await karaokeVideo(new Request('https://test/karaoke-video?video=' + id + '&token=private-token'), storage, restored, true);
  assert.equal(allowed.status,200); await allowed.arrayBuffer();
});

test('video: contest accepts one uploaded song per participant during selection only', async () => {
  const {storage, room, request} = setup(true);
  const {id} = await (await karaokeVideo(request(), storage, room, false)).json();
  const current = storage.kv.get('room');
  assert.equal(current.contest.songs.member1,id);
  assert.equal(current.current,null);
  assert.equal((await karaokeVideo(request(),storage,current,false)).status,409);
  current.contest.phase='singing'; delete current.contest.songs.member1;
  storage.kv.put('room', current);
  assert.equal((await karaokeVideo(request(),storage,current,false)).status,409);
});

test('video: cleanup preserves queued files and frees files after playing', async () => {
  const {storage,room,request}=setup();
  await karaokeVideo(request(),storage,room,false);
  const current=storage.kv.get('room');
  cleanKaraokeVideos(storage,current);
  assert.equal([...storage.kv.list({prefix:'video-meta:'})].length,1);
  current.current=null;
  cleanKaraokeVideos(storage,current);
  assert.equal([...storage.kv.list({prefix:'video-meta:'})].length,0);
  assert.equal([...storage.kv.list({prefix:'video-chunk:'})].length,0);
});

test('video: a room closing mid-upload cannot create media or a queue in the closed room', async () => {
  const {storage,room,request}=setup();
  const stream=new ReadableStream({start(controller){controller.enqueue(mp4());storage.kv.delete('room');controller.close();}});
  const req=request('POST',stream,{duplex:'half'});
  const response=await karaokeVideo(req,storage,room,false);
  assert.equal(response.status,409);
  assert.equal(storage.kv.get('room'),undefined);
  assert.equal([...storage.kv.list({prefix:'video-meta:'})].length,0);
  assert.equal([...storage.kv.list({prefix:'video-chunk:'})].length,0);
});

test('native video follows the shared clock when joining, pausing, seeking and resuming', async () => {
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const block=source.slice(source.indexOf("const uploadedVideo ="),source.indexOf('const karaokeVolume ='));
  const video={readyState:1,duration:200,currentTime:0,paused:true,loads:0,plays:0,
    load(){this.loads++;},play(){this.paused=false;this.plays++;return Promise.resolve();},pause(){this.paused=true;}};
  const nodes={'uploaded-video':video,'video-upload-form':{},'enable-video':{hidden:true}};
  const state={current:{key:'entry1',video:'upload:123'},playback:{playing:true}};
  let at=42;
  const context={gameAccount:null,$:id=>nodes[id],state,socket:{readyState:1},WebSocket:{OPEN:1},location:{origin:'https://atelier.test'},roomCode:'room1',
    readSession:()=>({token:'private-token'}),URL,position:()=>at,performance:{now:()=>5000},
    roomClock:{shouldSeek:(drift)=>drift>.2},blocked:false,host:()=>true,contestTurn:null,command:()=>{},notice:()=>{}};
  runInNewContext(block+'\nthis.sync=syncUploadedVideo;',context);
  context.sync();
  assert.equal(video.currentTime,42); assert.equal(video.paused,false);
  assert.ok(video.src.includes('token=private-token'));
  state.playback.playing=false; at=55; context.sync();
  assert.equal(video.currentTime,55); assert.equal(video.paused,true);
  state.playback.playing=true; at=80; context.sync();
  assert.equal(video.currentTime,80); assert.equal(video.paused,false);
  assert.equal(video.loads,1);
  context.gameAccount={id:'member'}; state.current.key='entry2'; context.sync();
  assert.equal(new URL(video.src).searchParams.has('token'),false);
});

test('shared controls enable skip only, while play/pause and seeking remain host controls', async()=>{
 const {readFileSync}=await import('node:fs');const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('function renderKaraokeControls()'),source.indexOf('let visibleSong;'));
 const nodes={play:{},skip:{},seek:{}};
 const c={$:id=>nodes[id],host:()=>false,state:{current:{key:'one'},sharedVideoControls:false},contestTurn:null};
 runInNewContext(code,c);c.renderKaraokeControls();assert.equal(nodes.skip.disabled,true);
 c.state.sharedVideoControls=true;c.renderKaraokeControls();assert.equal(nodes.skip.disabled,false);
 assert.equal(nodes.play.disabled,true);assert.equal(nodes.seek.disabled,true);
 c.contestTurn={phase:'rating'};c.renderKaraokeControls();assert.equal(nodes.skip.disabled,true);
});

test('contest skip respects the host shared-control choice and does not grant playback control',async()=>{
 const {karaokeInput,scoring}=await import('../src/scoring.js');
 const host={id:'host',name:'Host'},guest={id:'guest',name:'Guest'};
 const room={host:'host',members:new Map([[host.id,host],[guest.id,guest]]),sharedVideoControls:false,current:{key:'one'},
  contest:{phase:'singing',singer:'host',performances:[{id:'host',video:'abcdefghijk'},{id:'guest',video:'abcdefghijl'}],scores:scoring([host,guest])}};
 assert.equal(karaokeInput(room,guest,{type:'skip',key:'one'},100,()=>{}),undefined);
 room.sharedVideoControls=true;
 assert.equal(karaokeInput(room,guest,{type:'playback',key:'one',position:99,playing:false},100,()=>{}),undefined);
 assert.equal(karaokeInput(room,guest,{type:'skip',key:'one'},100,()=>{}),true);
 assert.equal(room.contest.performances[0].done,false);assert.equal(room.contest.singer,'guest');
});

test('video titles show the current YouTube title or uploaded filename without stale titles or HTML',async()=>{
 const {readFileSync}=await import('node:fs');const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('function updateVideoTitle()'),source.indexOf('function updateTimeline()'));
 const title={};let data={video_id:'abcdefghijk',title:'Mi canción'};
 const context={$:()=>title,state:{current:{video:'abcdefghijk'}},ready:true,player:{getVideoData:()=>data},uploadedTrack:()=>false};
 runInNewContext(code,context);context.updateVideoTitle();assert.equal(title.textContent,'Mi canción');
 data={video_id:'otrovideo',title:'Video anterior'};context.updateVideoTitle();assert.equal(title.textContent,'Cargando título del video…');
 context.state.current={video:'upload:1',title:'<b>archivo.mp4</b>'};context.uploadedTrack=()=>true;
 context.updateVideoTitle();assert.equal(title.textContent,'<b>archivo.mp4</b>');
 context.state.current=null;context.updateVideoTitle();assert.equal(title.hidden,true);
});

test('video: a real WebM is accepted and truncated MP4 boxes are discarded',async()=>{
  const {storage,room,request,values}=setup();
  for (const b of [mp4().subarray(0,80), mp4().subarray(0,-1),webm]) {
    assert.equal((await karaokeVideo(request('POST',b),storage,room,false)).status,400);
    assert.deepEqual([...values.keys()],['room']);
  }
  const truncated=request('POST',webm.subarray(0,-20),{headers:{'Content-Type':'video/webm'}});
  assert.equal((await karaokeVideo(truncated,storage,room,false)).status,400);
  const upload=request('POST',webm,{headers:{'Content-Type':'video/webm'}});
  assert.equal((await karaokeVideo(upload,storage,room,false)).status,200);
});

test('video: expire abandoned reservations without removing another queued file',async()=>{
  const {storage,room,request,values}=setup();
  await karaokeVideo(request(),storage,room,false);
  const current=storage.kv.get('room');
  storage.kv.put('video-meta:abandoned',{uploading:true,expiresAt:1,size:1000});
  storage.kv.put('video-chunk:abandoned:0',new Uint8Array(10));
  cleanKaraokeVideos(storage,current);
  assert.equal(values.has('video-chunk:abandoned:0'),false);
  assert.equal(values.has('video-meta:abandoned'),false);
  assert.ok(values.has('video-meta:'+current.current.video));
});

test('video: owner quota includes previous uploads and releases space on playback',async()=>{
  const {storage,room,request}=setup();
  await karaokeVideo(request(),storage,room,false);
  const current=storage.kv.get('room');
  const key='video-meta:'+current.current.video;
  storage.kv.put(key,{...storage.kv.get(key),size:50*1024*1024});
  assert.equal((await karaokeVideo(request(),storage,current,false)).status,409);
  current.current=null;
  storage.kv.put('room',current);
  assert.equal((await karaokeVideo(request(),storage,current,false)).status,200);
});

test('Discord upload can play before singing and control follows the active singer',async()=>{
 const {runInNewContext}=await import("node:vm");
 const source=await (await import('node:fs/promises')).readFile('public/app.js','utf8');
 const code=source.slice(source.indexOf('function renderKaraokeControls()'),source.indexOf('let visibleSong;'));
 const nodes={play:{},seek:{},skip:{}};
 const c={$:id=>nodes[id],self:'a',host:()=>true,uploadedTrack:()=>true,
   state:{current:{key:'one'},singers:[]},contestTurn:null};
 runInNewContext(code,c);
 c.renderKaraokeControls();
 assert.equal(nodes.play.disabled,false);
 c.host=()=>false;
 c.state.singers=['a','b'];
 c.renderKaraokeControls();
 assert.equal(nodes.play.disabled,false);
 assert.equal(nodes.skip.disabled,true);
 c.state.singers.shift();
 c.renderKaraokeControls();
 assert.equal(nodes.play.disabled,true);
});
