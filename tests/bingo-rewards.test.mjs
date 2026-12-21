import test from 'node:test';
import assert from 'node:assert/strict';
import {bingoPermission} from '../src/bingo-access.js';
import {prepareGameReward,gameRewardState,settleGameRewards} from '../src/game-rewards.js';
const uid='111111111111111111', other='222222222222222222';
const env={CAMI_API_ORIGIN:'https://cami.test',ATELIER_WEB_TOKEN:'test-service-token'};
function storage(){const data=new Map();return {get:k=>data.get(k),put:(k,v)=>data.set(k,structuredClone(v)),list:({prefix})=>new Map([...data].filter(([k])=>k.startsWith(prefix)))};}
function room(){return {bingoOrganizer:uid,bingo:{matchCode:'Round0000001',prize:5000,winner:{id:'one'},result:[{id:'one',discordId:uid,score:1},{id:'two',discordId:other,score:0}]}};}

test('Bingo permissions fail closed and use only the authenticated service identity',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{calls++;assert.equal(new URL(url).pathname,'/juegos/bingo/permisos');assert.equal(options.headers['X-Atelier-User'],uid);assert.equal(options.redirect,'manual');return Response.json({canCreate:true});});
 assert.equal(await bingoPermission(undefined,env),false);assert.equal(calls,0);
 assert.equal(await bingoPermission(uid,{}),false);assert.equal(await bingoPermission(uid,env),true);assert.equal(calls,1);
 t.mock.method(globalThis,'fetch',async()=>Response.json({canCreate:false}));assert.equal(await bingoPermission(uid,env),false);
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});assert.equal(await bingoPermission(uid,env),false);
});

test('Bingo payout is winner-only, idempotent and each round has its own retained job',async t=>{
 const kv=storage(),r=room();let requests=0;
 const ctx={storage:{kv,getAlarm:async()=>null,setAlarm:async()=>{}}};
 prepareGameReward(r,kv,Date.now());prepareGameReward(r,kv,Date.now());
 t.mock.method(globalThis,'fetch',async(url,options)=>{requests++;assert.equal(new URL(url).pathname,'/juegos/bingo/recompensas');const body=JSON.parse(options.body);assert.equal(body.prize,5000);assert.equal(body.organizer,uid);return Response.json({payouts:{[uid]:5000,[other]:0}});});
 await settleGameRewards(ctx,env);await settleGameRewards(ctx,env);assert.equal(requests,1);assert.deepEqual(gameRewardState(r,kv).payouts,{one:5000,two:0});
 r.bingo.matchCode='Round0000002';prepareGameReward(r,kv,Date.now());await settleGameRewards(ctx,env);assert.equal(requests,2);assert.equal(kv.list({prefix:'reward-job:'}).size,2);
});

test('unpaid rounds retry independently after moving on, without minting participation rewards',async t=>{
 const kv=storage(),r=room(),ctx={storage:{kv,getAlarm:async()=>null,setAlarm:async()=>{}}};
 prepareGameReward(r,kv,Date.now());
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));await settleGameRewards(ctx,env);
 const job=kv.get('reward-job:Round0000001');assert.equal(job.attempts,1);assert.ok(job.next);
 r.bingo.matchCode='Round0000002';r.bingo.result=null;job.next=Date.now();kv.put('reward-job:Round0000001',job);
 t.mock.method(globalThis,'fetch',async()=>Response.json({payouts:{[uid]:5000,[other]:0}}));await settleGameRewards(ctx,env);
 assert.deepEqual(kv.get('reward-job:Round0000001').payouts,{[uid]:5000,[other]:0});
});

test('a collectible uses the retained round job and requires the matching receipt',async t=>{
 const kv=storage(),r=room(),ctx={storage:{kv,getAlarm:async()=>null,setAlarm:async()=>{}}};
 r.bingo.prize=0;
 r.bingo.prizeItem={id:'atelier-001',name:'Fresita'};
 prepareGameReward(r,kv,Date.now());
 let calls=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   calls++;
   const body=JSON.parse(options.body);
   assert.equal(body.itemId,'atelier-001');
   assert.equal(body.prize,0);
   return Response.json({itemId:body.itemId,payouts:{[uid]:0,[other]:0}});
 });
 await settleGameRewards(ctx,env);
 await settleGameRewards(ctx,env);
 assert.equal(calls,1);
 assert.deepEqual(gameRewardState(r,kv).payouts,{one:0,two:0});
});
