import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/portal.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('function badgeImage('),source.indexOf('function decorationArt('));
const {badgeImage}=vm.runInNewContext(helper+';({badgeImage})');
test('all ten badge IDs resolve the uploaded artwork, including stale prize snapshots',()=>{
 const ids=['1584729162739097700','1584729170594758766','1584729178844962888','1584729181197963434','1584729174776741918','1584729168107536494','1584729172708818945','1584729176534159441','1584729183727394960','1584729164915675156'];
 [87,88,89,90,91,92,100,101,102,103].forEach((n,i)=>assert.equal(badgeImage({id:`atelier-${String(n).padStart(3,'0')}`,image:'old.webp'}),`https://cdn.discordapp.com/emojis/${ids[i]}.png?size=128`));
});
test('manual legacy badges update while unrelated items retain their artwork',()=>{
 assert.match(badgeImage({id:'manual',image:'https://cdn.discordapp.com/emojis/1577539689768943726.webp?size=128'}),/1584729162739097700/);
 assert.equal(badgeImage({id:'atelier-099',image:'/atelier/booster-roles/icono.png'}),'/atelier/booster-roles/icono.png');
 assert.equal(badgeImage({id:'atelier-001',image:'fresita.webp'}),'fresita.webp');
 assert.equal(badgeImage(null),null);
});

test('relic shelf is separate from equipped badges in both profiles', () => {
  const view = source.slice(source.indexOf('function profileView('), source.indexOf('function renderProfileCommunity('));
  const art = source.slice(source.indexOf('function badgeImage('), source.indexOf('function positionDecoration('));
  const make = (tag, text, cls) => ({
    tag, text, cls, children: [], append(...nodes) { this.children.push(...nodes); }
  });
  const render = vm.runInNewContext(view + art + ';profileView', {make});
  const heart = {name: 'Corazón de Algodón', image: 'https://cdn.discordapp.com/emojis/1584967641716490392.webp?size=128'};
  for (const publicPage of [false, true]) {
    const profile = {name: 'Maya', relics: [heart]};
    const shelf = render(profile, publicPage).children[0].children[1];
    assert.equal(shelf.children[0].text, '✧ Reliquias · 1/12');
    assert.equal(shelf.children[1].children[0].src, heart.image);
    assert.equal(render({name: 'Maya'}, publicPage).children[0].children.length, 1);
  }
});
