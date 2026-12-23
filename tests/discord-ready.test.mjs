import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from '../src/discord-ready.js';

test('retry only the handshake against the Discord parent, and clean up after READY',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const parent={};
  globalThis.window=Object.assign(new EventTarget(),{parent});
  globalThis.location={ancestorOrigins:['https://discord.com']};
  t.after(()=>{delete globalThis.window;delete globalThis.location;});
  let attempts=0;
  const ready=Promise.withResolvers();
  const sdk={source:{},ready:()=>ready.promise,handshake(){attempts++;ready.resolve();}};
  const pending=connect(sdk,()=>{});
  t.mock.timers.tick(1800);
  await pending;
  assert.equal(sdk.source,parent);
  assert.equal(sdk.sourceOrigin,'https://discord.com');
  t.mock.timers.tick(15000);
  assert.equal(attempts,1);
  location.ancestorOrigins=['https://example.org'];
  const silent={source:{},ready:()=>new Promise(()=>{}),handshake(){}};
  const failed=connect(silent,()=>{});
  t.mock.timers.tick(16000);
  await assert.rejects(failed,/D01/);
  assert.notEqual(silent.source,parent);
});

test('nested Discord Activity binds commands to the responding Discord ancestor',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const parent={},top={},clientId='1570951981105684540';
  const shell='https://shell.'+clientId+'.discordsays.com';
  globalThis.window=Object.assign(new EventTarget(),{parent,top});
  globalThis.location={ancestorOrigins:[shell,'https://discord.com']};
  t.after(()=>{delete globalThis.window;delete globalThis.location;});
  for (const relay of [false,true]) {
    const ready=Promise.withResolvers();
    const sdk={clientId,source:parent,sourceOrigin:shell,ready:()=>ready.promise,handshake(){}};
    const pending=connect(sdk,()=>{});
    t.mock.timers.tick(6000);
    assert.equal(sdk.source,top);
    assert.equal(sdk.sourceOrigin,'https://discord.com');
    const reply=(source,origin)=>window.dispatchEvent(Object.assign(new Event('message'),{
      source,origin,data:[1,{evt:'READY'}]
    }));
    reply(parent,'https://example.org');
    assert.equal(sdk.source,top);
    if (relay) reply(parent,'https://'+clientId+'.discordsays.com');
    else reply(top,'https://discord.com');
    ready.resolve();
    await pending;
    assert.equal(sdk.source,relay?parent:top);
    assert.equal(sdk.sourceOrigin,relay?shell:'https://discord.com');
  }
});

test('mobile finds the Discord ancestor between shell and outer frame',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const clientId='1570951981105684540',shell='https://shell.'+clientId+'.discordsays.com';
  const middle={},parent={parent:middle};
  globalThis.window=Object.assign(new EventTarget(),{parent,top:{}});
  globalThis.location={ancestorOrigins:[shell,'https://discord.com','https://example.org']};
  t.after(()=>{delete globalThis.window;delete globalThis.location;});
  const ready=Promise.withResolvers();
  const sdk={platform:'mobile',clientId,source:parent,sourceOrigin:shell,ready:()=>ready.promise,handshake(){}};
  const pending=connect(sdk,()=>{});
  t.mock.timers.tick(4000);
  assert.equal(sdk.source,middle);
  assert.equal(sdk.sourceOrigin,'https://discord.com');
  ready.resolve();
  await pending;
});
