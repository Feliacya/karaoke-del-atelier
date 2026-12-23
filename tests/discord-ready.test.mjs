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
