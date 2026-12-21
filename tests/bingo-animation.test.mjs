import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function player(reduced=false){
 const elements=new Map(),timers=new Map();let timerId=0;
 class Element{
  constructor(){this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(name,value){this[name]=value;}
  querySelector(selector){return get(selector);}
  animate(){} scrollIntoView(){}
 }
 const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const context=vm.createContext({document:{createElement:()=>new Element()},$:get,
  state:{bingo:true,host:'host',members:[{id:'host',name:'Host'},{id:'guest',name:'Guest'}]},self:'host',
  matchMedia:()=>({matches:reduced}),send(){},fadeGame(){},api:async()=>({balance:0}),updateHeaderBalance(){},
  setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(fs.readFileSync(new URL('../public/bingo.js',import.meta.url),'utf8'),context);
 const render=view=>{context.next=view;vm.runInContext('bingoGame.render(next)',context);};
 const view={round:'one',phase:'playing',pattern:[0],totalRounds:2,roundIndex:1,prize:1000,host:true,
  called:[],last:null,drawing:false,remaining:75,card:null,marks:[],winner:null,canClaim:false};
 return {render,get,timers,view};
}

test('draw animation never presents a number before reveal; presentation cancels on the next draw or round',()=>{
 const p=player();p.render(p.view);
 p.render({...p.view,drawing:true});assert.equal(p.get('bingo-theatre').dataset.scene,'drawing');assert.equal(p.get('bingo-ball-label').textContent,'…');assert.equal(p.get('.bingo-cami-number').textContent,'');assert.equal(p.get('bingo-draw').disabled,true);
 const shown={...p.view,last:7,called:[7]};p.render(shown);assert.equal(p.get('bingo-theatre').dataset.scene,'revealing');assert.equal(p.get('.bingo-cami-number').textContent,'7');assert.equal(p.timers.size,1);
 p.render({...shown,drawing:true});assert.equal(p.timers.size,0);assert.equal(p.get('.bingo-cami-number').textContent,'');
 p.render({...shown,last:8,called:[7,8]});const cb=[...p.timers.values()][0];cb();assert.equal(p.get('bingo-theatre').dataset.scene,'shown');
 p.render({...p.view,round:'two'});assert.equal(p.timers.size,0);assert.equal(p.get('bingo-theatre').dataset.scene,'idle');
});

test('reduced motion presents immediately and reconnection preserves the revealed number without a new timer',()=>{
 const p=player(true);p.render(p.view);p.render({...p.view,last:22,called:[22]});assert.equal(p.get('bingo-theatre').dataset.scene,'shown');assert.equal(p.get('.bingo-cami-number').textContent,'22');assert.equal(p.timers.size,0);
 const resumed=player();resumed.render({...resumed.view,last:30,called:[30]});assert.equal(resumed.get('bingo-theatre').dataset.scene,'shown');assert.equal(resumed.timers.size,0);
});

test('the ticket keeps the last revealed number while the next ball spins',()=>{
 const p=player(true);
 for(const [last,drawing] of [[null,false],[56,false],[56,true],[75,false]]) {
  p.render({...p.view,last,drawing});
  assert.equal(p.get('bingo-ticket-last').textContent,'Último número: '+(last??'—'));
 }
});
