import test from 'node:test';
import assert from 'node:assert/strict';
import {actionAllowed,entrance,roomAdmission} from '../src/traffic.js';
import {camiRoute} from '../src/cami.js';
import {readFileSync} from 'node:fs';

const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url)));
function limits(){
  return Object.fromEntries(config.ratelimits.map(({name,simple})=>{
    const counts=new Map();
    return [name,{async limit({key}){
      counts.set(key,(counts.get(key)??0)+1);
      return {success:counts.get(key)<=simple.limit};
    }}];
  }));
}
const req=new Request('https://test.local/live', {headers:{'CF-Connecting-IP':'192.0.2.1'}});

test('el cupo de creación no bloquea a los demás ni impide reconectar',async()=>{
  const env=limits();
  for(let i=0;i<5;i++) assert.equal(await roomAdmission(req,env,{id:'A'},false),undefined);
  const denied=await roomAdmission(req,env,{id:'A'},false);
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get('Retry-After'),'60');
  assert.equal(await roomAdmission(req,env,{id:'B'},false),undefined);
  for(let i=0;i<20;i++) {
    assert.equal(await roomAdmission(req,env,{id:String(i)},true),undefined);
    for(let j=0;j<3;j++) assert.equal(await roomAdmission(req,env,null,true),undefined);
  }
  assert.equal((await roomAdmission(req,env,null,true)).status,429);
  assert.equal(await roomAdmission(req,env,{id:'A'},true),undefined);
});

test('los grupos de tráfico aíslan la reproducción y permiten cerrar sesión',async()=>{
  const env=limits();
  for(let i=0;i<240;i++) assert.equal(await entrance(req,env,'/api/session'),undefined);
  assert.equal((await entrance(req,env,'/api/cami/saldo')).status,429);
  for(const path of ['/live','/auth/logout','/app.js','/api/juegos/video'])
    assert.equal(await entrance(req,env,path),undefined);
});

test('se frena una lectura pública antes de contactar con Railway',async()=>{
  const url=new URL('https://test.local/api/cami/perfiles/111111111111111111');
  const response=await camiRoute(new Request(url),{CAMI_READ_LIMIT:{limit:async()=>({success:false})}},url);
  assert.equal(response.status,429);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
});

test('se recupera el cupo de acciones sin cortar audio, dibujo o sincronización',()=>{
  const session={id:'a'};
  for(let i=0;i<24;i++) assert.equal(actionAllowed(session,'bingo-mark',10),true);
  assert.equal(actionAllowed(session,'bingo-mark',2009),false);
  for(const type of ['signal','draw-stroke','clock','chat-send','ice-refresh'])
    assert.equal(actionAllowed(session,type,2009),true);
  assert.equal(actionAllowed(session,'bingo-mark',2010),true);
});
