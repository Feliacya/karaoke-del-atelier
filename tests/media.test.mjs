import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {imageMime} from '../src/media.js';
import {topImage,releaseTopImages} from '../src/top-images.js';

const sample = ext => readFileSync(new URL('./media/tiny.'+ext,import.meta.url));
test('bounded image containers accept the four formats and reject damaged files',()=>{
  for (const ext of ['png','jpeg','gif','webp']) {
    const bytes = sample(ext);
    assert.equal(imageMime(bytes),'image/'+ext);
    assert.equal(imageMime(bytes.subarray(0,-2)),null);
  }
  const png=sample('png');
  png[png.length-14] ^= 1;
  assert.equal(imageMime(png),null);
  const gif=sample('gif');
  gif.writeUInt16LE(65535,6);
  gif.writeUInt16LE(65535,8);
  assert.equal(imageMime(gif),null);
  png.writeUInt32BE(10000000,16);
  assert.equal(imageMime(png),null);
  assert.equal(imageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),null);
});

test('Tops checks type, session on completion, and keeps only revealed images on departure',async()=>{
  const member={id:crypto.randomUUID(),discordId:'A',token:'valid'};
  const room={code:'example',members:new Map([[member.id,member]]),top:{size:2,revealed:[]}};
  const values=new Map([['room',room]]);
  const storage={kv:{get:k=>values.get(k),put:(k,v)=>values.set(k,v),delete:k=>values.delete(k)}};
  function upload(rank,type='image/png') {
    return topImage(new Request('https://test/top-image?rank='+rank,{method:'POST',headers:{
      'Content-Type':type,'X-Game-Viewer':'A','X-Room-Token':'valid'},body:sample('png')}),storage,room,false);
  }
  assert.equal((await upload(1,'image/jpeg')).status,400);
  const first=(await (await upload(1)).json()).id;
  const second=(await (await upload(2)).json()).id;
  assert.ok(first && second);
  room.top.revealed.push({video:first});
  releaseTopImages(room,member,storage.kv);
  assert.ok(values.has(first));
  assert.ok(!values.has(second));
  const pending=upload(2);
  member.token='new-session';
  assert.equal((await pending).status,409);
  assert.ok(!values.has(second));
});
