import test from 'node:test';
import assert from 'node:assert/strict';
import {discordRoute, discordIdentity} from '../src/discord.js';

const origin='https://atelier.test';
const user={id:'123456789012345678',username:'Test'};
function fixture(t){
  const revoked=new Map();
  const env={
    ATELIER_ORIGIN:origin,ATELIER_SESSION_SECRET:'test-only-session-secret-32-characters',
    DISCORD_CLIENT_ID:'test-client',DISCORD_CLIENT_SECRET:'test-secret',
    DISCORD_GUILD_ID:'123456789012345679',DISCORD_BOT_TOKEN:'test-bot',
    SESSION_REVOCATIONS:{getByName:id=>({
      active:async()=>!revoked.has(id),
      revoke:async exp=>revoked.set(id,exp)
    })}
  };
  t.mock.method(globalThis,'fetch',async input=>{
    const path=new URL(input).pathname;
    if(path.endsWith('/oauth2/token'))return Response.json({access_token:'test'});
    if(path.endsWith('/users/@me'))return Response.json(user);
    if(path.endsWith('/members/'+user.id))return Response.json({user,roles:[]});
    throw Error('Unexpected request');
  });
  const route=(path,headers={},method='GET')=>{
    const url=new URL(path,origin);
    return discordRoute(new Request(url,{method,headers}),env,url);
  };
  async function login(){
    const start=await route('/auth/discord');
    const state=new URL(start.headers.get('Location')).searchParams.get('state');
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const result=await route('/auth/discord/callback?code=test&state='+state,{cookie});
    const session=result.headers.getSetCookie().find(x=>x.startsWith('__Host-atelier-session='));
    assert.match(session,/HttpOnly; Secure; SameSite=Lax; Max-Age=28800/);
    return session.split(';')[0];
  }
  return {env,route,login,revoked};
}

test('Discord logout revokes just the signed login and takes precedence over cached membership',async t=>{
  const {route,login,revoked}=fixture(t);
  const cookie=await login(), other=await login();
  const profile=async cookie=>(await route('/api/session',{cookie})).json();
  assert.equal((await profile(cookie)).user.id,user.id);
  assert.equal((await route('/auth/logout',{cookie,origin:'https://other.test'},'POST')).status,403);
  assert.equal(revoked.size,0);
  const logout=await route('/auth/logout',{cookie,origin},'POST');
  assert.equal(logout.status,303);
  assert.equal(logout.headers.getSetCookie().length,2);
  assert.equal(revoked.size,1);
  assert.equal((await profile(cookie)).user,null);
  assert.equal((await profile(other)).user.id,user.id);
});

test('Discord identity fails closed if session validation is unavailable',async t=>{
  const {env,login}=fixture(t);
  const cookie=await login();
  env.SESSION_REVOCATIONS.getByName=()=>{throw Error('offline')};
  const result=await discordIdentity(new Request(origin,{headers:{cookie}}),env);
  assert.equal(result.user,undefined);
  assert.equal(result.problem,'discord');
});

test('room tokens are scoped to a tab and expire without deleting preferences',async()=>{
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const storage=()=>Object.create({
    getItem(key){return this[key]??null}, setItem(key,value){this[key]=value}, removeItem(key){delete this[key]}
  });
  const localStorage=storage(),sessionStorage=storage();
  let now=1000;
  const context={URL,localStorage,sessionStorage,Date:{now:()=>now},gameAccount:user,roomCode:null,
    location:{origin},history:{replaceState(){}}};
  runInNewContext(source.slice(source.indexOf('function sessionKey('),source.indexOf('let reconnectUntil')),context);
  localStorage.setItem('atelier:mic-volume','150');
  const key=context.sessionKey('room:abc');
  localStorage.setItem(key,JSON.stringify({id:'player',token:'old'}));
  localStorage.setItem(context.sessionKey('lastRoom'),'abc');
  context.migrateRoomSession();
  assert.equal(localStorage.getItem(key),null);
  assert.equal(context.readSession('abc').token,'old');
  now+=300001;
  assert.equal(context.readSession('abc'),null);
  context.rememberSession({code:'abc',id:'player',token:'current',mode:'bingo'});
  assert.equal(context.readSession('abc').token,'current');
  assert.equal(localStorage.getItem(key),null);
  now+=8*3600000;
  assert.equal(context.readSession('abc'),null);
  assert.equal(sessionStorage.getItem(key),null);
  assert.equal(localStorage.getItem('atelier:mic-volume'),'150');
});
