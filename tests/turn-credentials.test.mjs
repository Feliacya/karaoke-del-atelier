import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TurnCredentials,staticIceServers,turnConfigured} from '../src/turn-credentials.js';
const env={TURN_KEY_ID:'0123456789abcdef0123456789abcdef',TURN_KEY_API_TOKEN:'server-only-key'};
const generated={iceServers:[{urls:['stun:stun.cloudflare.com:3478']},{urls:['turn:turn.cloudflare.com:3478?transport=udp','turns:turn.cloudflare.com:443?transport=tcp'],username:'short-lived-user',credential:'short-lived-password'}]};

test('TURN: generate temporary credentials on server and never return the principal key',async()=>{
 const calls=[];
 const service=new TurnCredentials(env,async(url,options)=>{calls.push({url,options});return Response.json(generated,{status:201});});
 const result=await service.get('member1',1000);
 assert.equal(calls[0].url,'https://rtc.live.cloudflare.com/v1/turn/keys/'+env.TURN_KEY_ID+'/credentials/generate-ice-servers');
 assert.equal(calls[0].options.headers.Authorization,'Bearer server-only-key');
 assert.equal(JSON.parse(calls[0].options.body).ttl,21600);
 assert.equal(result.expiresAt,21601000);
 assert.equal(JSON.stringify(result).includes('server-only-key'),false);
 assert.equal(result.iceServers[1].urls[1],'turns:turn.cloudflare.com:443?transport=tcp');
});

test('TURN: concurrent requests per member are deduplicated, cached and refreshed',async()=>{
 let count=0;const service=new TurnCredentials(env,async()=>{count++;return Response.json(generated);});
 await Promise.all([service.get('member1',1000),service.get('member1',1000)]);
 assert.equal(count,1);
 await service.get('member1',2000);assert.equal(count,1);
 await service.get('member2',2000);assert.equal(count,2);
 await service.get('member1',31*60000);assert.equal(count,3);
});

test('TURN: missing cloud keys preserve static TURN and do not contact the provider',async()=>{
 const fallback={TURN_URL:'turn:relay.example:3478, turns:relay.example:443',TURN_USERNAME:'u',TURN_CREDENTIAL:'p'};
 const service=new TurnCredentials(fallback,async()=>{throw new Error('must not fetch')});
 const result=await service.get('member');assert.equal(result.expiresAt,null);
 assert.deepEqual(result.iceServers,staticIceServers(fallback));
 assert.equal(turnConfigured(env),true);assert.equal(turnConfigured(fallback),true);assert.equal(turnConfigured({}),false);
});

test('TURN: invalid, unavailable and relay-less responses fail without exposing key material',async()=>{
 for(const [config,fetcher] of [[{...env,TURN_KEY_ID:'../wrong'},async()=>Response.json(generated)],
  [env,async()=>new Response('sensitive body',{status:403})],
  [env,async()=>Response.json({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]})]]){
  await assert.rejects(new TurnCredentials(config,fetcher).get('member'),error=>!error.message.includes('server-only-key')&&!error.message.includes('sensitive body'));
 }
});

test('TURN: the default transport invokes native fetch with the Workers global receiver', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', function (url, options) {
    assert.equal(this, globalThis);
    assert.equal(new URL(url).origin, 'https://rtc.live.cloudflare.com');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'manual');
    calls++;
    return Promise.resolve(Response.json(generated));
  });
  const result = await new TurnCredentials(env).get('test');
  assert.deepEqual(result.iceServers, generated.iceServers);
  assert.equal(calls, 1);
});

test('TURN limita las emisiones nuevas por cuenta sin cobrar aciertos de caché ni llamadas simultáneas',async()=>{
 const keys=[];
 let issued=0;
 const config={...env,TURN_LIMIT:{limit:async({key})=>{keys.push(key);return {success:keys.length===1};}}};
 const service=new TurnCredentials(config,async()=>{issued++;return Response.json(generated);});
 await Promise.all([service.get('alex',0),service.get('alex',0)]);
 await service.get('alex',1000);
 await assert.rejects(service.get('alex',31*60000),/quota/);
 assert.deepEqual(keys,['alex','alex']);
 assert.equal(issued,1);
});
