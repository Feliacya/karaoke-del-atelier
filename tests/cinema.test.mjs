import {activityRoute} from '../src/activity.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {programme, control, sync} from '../src/cinema.js';
import {cinemaRoute} from '../src/cinema-route.js';
import {cinemaLogin, cinemaViewer, discordIdentity} from '../src/discord.js';
import {serveFilm,uploadFilm,PART,MAX} from '../src/cinema-storage.js';

function show() {
  return {...programme(),queue:['a','b','c'].map(id=>({id,duration:10}))};
}
test('shared playhead carries elapsed time across clips and stops after the credits',()=>{
  const s=show();
  assert.ok(control(s,{type:'play',revision:0},1000));
  sync(s,23000);
  assert.equal(s.queue[0].id,'c');
  assert.equal(s.position,2);
  sync(s,32000);
  assert.deepEqual(s.queue,[]);
  assert.equal(s.playing,false);
});
test('a stale click cannot skip another film, pause and seek survive reconnect',()=>{
  const s=show();
  const action=(type,id,position)=>control(s,{type,id,position,revision:s.revision},1000);
  assert.ok(action('down','b'));
  assert.equal(s.queue[1].id,'c');
  assert.ok(action('select','c'));
  assert.equal(control(s,{type:'next',revision:0},2000),false);
  assert.equal(s.queue[0].id,'c');
  assert.ok(action('pause'));
  assert.ok(action('seek',null,7));
  assert.ok(!action('seek',null,Infinity));
  sync(s,100000);
  assert.equal(s.position,7);
  assert.ok(action('remove','a'));
  assert.ok(action('next'));
  assert.equal(s.queue[0].id,'b');
  assert.ok(action('end'));
  assert.equal(s.queue.length,0);
});
test('multi-gigabyte uploads reserve metadata only, enforce ownership and reject missing parts',async()=>{
  const kv=new Map();
  kv.list=()=>[];
  kv.put=kv.set.bind(kv);
  const storage={kv,setAlarm:async()=>{}};
  const bucket={createMultipartUpload:async()=>({uploadId:'one'}),resumeMultipartUpload:()=>({abort:async()=>{}})};
  async function call(path,owner='staff',data={}) {
    const url=new URL('https://internal/'+path);
    return uploadFilm(storage,bucket,new Request(url,{method:'POST',headers:{'X-Cinema-User':owner},body:JSON.stringify(data)}),url);
  }
  const film={size:5*1024**3,title:'Película',duration:7200,type:'video/mp4'};
  assert.equal((await call('begin','staff',{...film,size:MAX+1})).status,400);
  const {id,partSize}=await (await call('begin','staff',film)).json();
  assert.equal(partSize,PART);
  assert.equal((await call('part?id='+id+'&part=1','stranger')).status,403);
  assert.equal((await call('finish?id='+id)).status,400);
  assert.ok((await call('cancel?id='+id)).ok);
  assert.ok(!kv.has('pending'));
});
test('media streams the requested range near the end of an 8 GiB file',async()=>{
  const size=8*1024**3;
  const bucket={get:async(key,{range})=>{
    assert.deepEqual(range,{offset:size-32,length:32});
    return {body:new Uint8Array(32)};
  }};
  const req=range=>new Request('https://internal/media',{headers:{Range:range}});
  const film={id:'one',size,type:'video/mp4'};
  const response=await serveFilm(bucket,req('bytes=-32'),film);
  assert.equal(response.status,206);
  assert.equal(response.headers.get('Content-Range'),`bytes ${size-32}-${size-1}/${size}`);
  assert.equal((await serveFilm(bucket,req('bytes='+size+'-'),film)).status,416);
});
test('activity session requires Discord membership, never grants portal or projection controls',async t=>{
  const id='123456789012345678';
  const env={ATELIER_ORIGIN:'https://atelier.test',ATELIER_SESSION_SECRET:'s'.repeat(40),
    DISCORD_CLIENT_ID:id,DISCORD_CLIENT_SECRET:'secret',DISCORD_GUILD_ID:id,DISCORD_BOT_TOKEN:'bot'};
  let member=false;
  t.mock.method(globalThis,'fetch',async input=>{
    const path=new URL(input).pathname;
    if(path.endsWith('/oauth2/token')) return Response.json({access_token:'test',scope:'identify applications.commands'});
    if(path.endsWith('/users/@me')) return Response.json({id});
    if(path.endsWith('/members/'+id)) return Response.json({user:{id}},{status:member?200:404});
    throw Error('Unexpected request');
  });
  const login=()=>cinemaLogin(new Request('https://atelier.test/cine-activity/api/cine/login',
    {method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({code:'test'})}),env);
  assert.equal((await login()).status,403);
  member=true;
  const response=await login();
  assert.match(response.headers.get('set-cookie'),/HttpOnly; SameSite=None; Partitioned/);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const url=new URL('https://atelier.test/cine-activity/api/cine/control');
  const request=new Request(url,{method:'POST',headers:{cookie,'X-Cinema-Manager':'1'}});
  env.SESSION_REVOCATIONS={getByName:()=>({active:async()=>true})};
  const game=(path,method='GET',origin='https://'+id+'.discordsays.com',auth=cookie)=>{
    const target=new URL('https://atelier.test/cine-activity'+path);
    return activityRoute(new Request(target,{method,headers:{cookie:auth,origin}}),env,target,async inner=>{
      assert.equal(inner.headers.has('Cookie'),false);
      assert.equal((await discordIdentity(inner,env)).user.id,id);
      return new Response('ok');
    });
  };
  assert.deepEqual(await (await game('/api/session?check=1')).json(),{active:true});
  assert.equal((await game('/api/session?check=1','GET',undefined,'')).status,401);
  for(const path of ['/api/session','/live','/api/juegos/salas','/api/juegos/bingo/permisos'])
    assert.equal((await game(path)).status,200);
  assert.equal((await game('/api/juegos/imagen','POST')).status,200);
  assert.equal((await game('/live','GET','https://other.test')).status,403);
  assert.equal((await game('/api/session','GET',undefined,'')).status,401);
  for (const method of ['GET','POST']) {
    assert.equal((await game('/api/juegos/video',method)).status,200);
    assert.equal((await game('/api/juegos/video',method,undefined,'')).status,401);
    assert.equal((await game('/api/juegos/video',method,'https://other.test')).status,403);
  }
  for (const path of ['/api/cami/cuenta','/plushmaker','/auth/discord'])
    assert.equal((await game(path)).status,404);
  assert.equal(await cinemaViewer(request,env),id);
  assert.equal((await discordIdentity(request,env)).user,undefined);
  assert.equal((await cinemaRoute(request,env,url)).status,401);
  const web=new URL('https://atelier.test/api/cine/control');
  assert.equal((await cinemaRoute(new Request(web,{method:'POST',headers:{Origin:'https://other.test'}}),env,web)).status,403);
});

test('the web booth checks the role, origin and login before issuing internal authority',async t=>{
  const id='123456789012345678', origin='https://atelier.test';
  const {discordRoute}=await import('../src/discord.js');
  let staff=false, forwarded=0;
  const env={ATELIER_ORIGIN:origin,ATELIER_SESSION_SECRET:'s'.repeat(40),
    DISCORD_CLIENT_ID:id,DISCORD_CLIENT_SECRET:'secret',DISCORD_GUILD_ID:id,DISCORD_BOT_TOKEN:'bot',
    CAMI_API_ORIGIN:'https://cami.test',ATELIER_WEB_TOKEN:'key',
    SESSION_REVOCATIONS:{getByName:()=>({active:async()=>true})},
    CINEMA:{getByName:()=>({fetch:(url,{headers})=>{
      forwarded++;
      assert.equal(headers.get('X-Cinema-User'),id);
      assert.equal(headers.get('X-Cinema-Manager'),url.endsWith('/control')?'1':'0');
      return Response.json({});
    }})}};
  t.mock.method(globalThis,'fetch',async input=>{
    const path=new URL(input).pathname;
    if(path.endsWith('/oauth2/token')) return Response.json({access_token:'test'});
    if(path.endsWith('/users/@me')) return Response.json({id,username:'prueba'});
    if(path.endsWith('/members/'+id)) return Response.json({user:{id},roles:[]});
    if(path.endsWith('/permisos')) return Response.json({canCreate:staff});
    throw Error('Unexpected request');
  });
  const start=new URL('/auth/discord?volver=/cine',origin);
  const auth=await discordRoute(new Request(start),env,start);
  const state=new URL(auth.headers.get('Location')).searchParams.get('state');
  const callback=new URL('/auth/discord/callback?code=test&state='+state,origin);
  const login=await discordRoute(new Request(callback,{headers:{cookie:auth.headers.get('set-cookie').split(';')[0]}}),env,callback);
  const cookie=login.headers.getSetCookie().find(x=>x.startsWith('__Host-atelier-session=')).split(';')[0];
  const call=path=>{
    const url=new URL('/api/cine/'+path,origin);
    return cinemaRoute(new Request(url,{method:'POST',headers:{cookie,Origin:origin,'X-Cinema-Manager':'1','Content-Length':'2'},body:'{}'}),env,url);
  };
  assert.equal((await call('control')).status,403);
  assert.equal((await call('begin')).status,403);
  assert.equal(forwarded,0);
  staff=true;
  assert.ok((await call('control')).ok);
  assert.ok((await call('part')).ok);
  assert.equal(forwarded,2);
});

test('Activity exchange follows Discord form encoding and redacts OAuth failures',async t=>{
  const id='123456789012345678';
  const env={ATELIER_ORIGIN:'https://atelier.test',ATELIER_SESSION_SECRET:'s'.repeat(40),
    DISCORD_CLIENT_ID:id,DISCORD_CLIENT_SECRET:'secret',DISCORD_GUILD_ID:id,DISCORD_BOT_TOKEN:'bot'};
  let reason,request;
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    request=new Request(url,init);
    if(reason==='redirect') return Response.redirect('https://example.org/');
    return Response.json({error:reason,error_description:'sensitive'},{status:400});
  });
  for(const [error,tag] of [['invalid_client','E03'],['invalid_grant','E04'],['invalid_request','E05'],['redirect','E08']]){
    reason=error;
    const response=await cinemaLogin(new Request('https://atelier.test/cine-activity/api/cine/login',
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'a+b'})}),env);
    assert.equal(request.url,'https://discord.com/api/oauth2/token');
    assert.equal(request.redirect,'manual');
    assert.equal(request.headers.get('content-type'),'application/x-www-form-urlencoded');
    assert.equal((await request.formData()).get('code'),'a+b');
    const data=await response.json();
    assert.ok(data.stage.startsWith(tag));
    assert.ok(!JSON.stringify(data).includes('sensitive'));
  }
});
