const stages={waiting:'Mesa abierta',pre:'Preflop',flop:'Flop',turn:'Turn',river:'River',end:'Revancha'};
const suits={h:'♥',d:'♦',s:'♠',c:'♣'};
const fmt=n=>n.toLocaleString('es-ES',{useGrouping:'always'});
function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text!==undefined) node.textContent=text;
  return node;
}
function card(code){
  if(!code) return el('span','pk-card blank');
  if(code==='back') return el('span','pk-card reverse','♥');
  const c=el('span','pk-card '+('hd'.includes(code[1])?'red':''));
  c.append(el('span','',code[0]==='T'?'10':code[0]),el('span','',suits[code[1]]));
  return c;
}

const guide=[
  ['Escalera real','Th Jh Qh Kh Ah','Del 10 al as, todo del mismo palo.'],
  ['Escalera de color','5s 6s 7s 8s 9s','Cinco cartas consecutivas del mismo palo.'],
  ['Póquer','8h 8s 8d 8c Ks','Cuatro cartas del mismo valor.'],
  ['Full','Qh Qc Qd 3s 3d','Un trío y una pareja.'],
  ['Color','Ad Jd 8d 5d 2d','Cinco cartas del mismo palo.'],
  ['Escalera','4h 5s 6d 7h 8c','Cinco valores seguidos. El as puede ir antes del 2 o después del rey.'],
  ['Trío','7h 7s 7d Kc 2h','Tres cartas del mismo valor.'],
  ['Doble pareja','Jh Jc 5s 5d 9h','Dos parejas de valores distintos.'],
  ['Pareja','Kh Kc 9d 5s 3h','Dos cartas del mismo valor.'],
  ['Carta alta','Ah Qs 8c 5d 2s','Sin combinación, se compara primero la carta más alta.']
];
const lessons=[
  ['Objetivo','Ganas el bote si los demás se retiran o si tienes la mejor mano al final. El bote reúne lo que todos han apostado. En «Manos» verás qué combinaciones ganan a otras. Puedes mirar gratis antes de sentarte.'],
  ['Cómo leer las cartas','De menor a mayor van del 2 al 10, J (jota), Q (reina), K (rey) y A (as). Los cuatro palos son corazones ♥, diamantes ♦, tréboles ♣ y picas ♠. Ningún palo vale más que otro.'],
  ['Tus dos cartas','Recibes dos cartas privadas. Las del centro son para todos. Forma la mejor mano de cinco cartas usando dos, una o ninguna de las tuyas.'],
  ['Un ejemplo','Tienes un as y un rey. Sale otro rey en la mesa. ¡Ya tienes pareja! Se iluminan los dos reyes. Las cartas que faltan todavía pueden cambiar el resultado.'],
  ['Cómo se reparte','Primero se apuesta con dos cartas privadas. Después salen tres comunes (flop), una cuarta (turn) y la última (river). Hay una ronda de apuestas en cada paso.'],
  ['Tu turno','Pasar cuesta cero. Igualar añade lo que te falta para alcanzar la apuesta actual. Retirarte te deja fuera de esta mano y pierdes solo lo ya apostado.'],
  ['Apostar o subir','El número indica tu apuesta total en esta ronda. Si pusiste 20 y subes a 60, añades 40. Todo coloca el máximo en el campo. Pulsa Apostar o Subir a para confirmar.'],
  ['Botones y tiempo','Eliges desde 100 botones hasta todo tu saldo. Si apuestas todo y otros ponen más, solo juegas por la parte que cubriste. Dos personas ponen las ciegas de 10 y 20 automáticamente. Tienes 35 segundos por turno. Si se acaba el tiempo, pasas si es gratis o te retiras.'],
  ['Al final','Recuperas lo que no apostaste y tu parte del bote si ganaste. En empate se reparte. Si dos jugadores tienen la misma pareja, las demás cartas de su mejor mano pueden desempatar.']
];

export function openPoker(close){
  const root=el('div','poker');
  root.innerHTML=`
    <header><button class="pk-exit">‹ Juegos</button><div>Póker <span>Texas Hold’em</span></div>
    <div class="pk-help"><button class="pk-hands">Manos</button><button class="pk-learn">Tutorial</button></div>
    <div class="pk-bank"><img src="/atelier/saldo/botones.png" alt="Botones"><span>…</span></div></header>
    <div class="pk-stage"><div class="pk-effects"></div><div class="pk-felt"></div>
      <div class="pk-center"><div class="pk-pot"></div><div class="pk-board"></div>
      <div class="pk-label"></div></div><div class="pk-seats"></div>
    </div>
    <div class="pk-info" role="status">Conectando con Cami…</div>
    <div class="pk-controls"></div><div class="pk-error" role="alert"></div>
    <dialog><h2>Sentarte a jugar</h2><p></p>
      <div class="pk-buy"><label>Botones para esta mano<input required type="number" inputmode="numeric" step="1"></label><button class="pk-max">Todo mi saldo</button><div class="pk-limit"></div></div>
      <p>Ciegas de 10 y 20. Tienes 35 segundos por turno. Si no respondes, pasas o te retiras si hay una apuesta. Salir del menú no detiene la mano.</p>
      <button class="pk-no">Cancelar</button> <button class="pk-yes primary">Reservar entrada</button>
    </dialog>
    <dialog class="pk-book" aria-labelledby="pk-heading">
      <div class="pk-book-head"><h2 id="pk-heading"></h2><button class="pk-return">Volver a la mesa</button></div>
      <div class="pk-notice"></div><div class="pk-pages"></div>
    </dialog>`;
  document.body.append(root);
  const $=s=>root.querySelector(s);
  const controls=$('.pk-controls'), dialog=$('dialog');
  let confirmExit=false, reading=false;
  let state, timer, pending=false, ended=false, deadline=0, generation=0;
  const button=(label,action,cls='')=>{
    const btn=el('button',cls,label);
    btn.onclick=action;
    controls.append(btn);
    return btn;
  };
  const book=$('.pk-book');
  const pages=$('.pk-pages');
  function example(codes,lit=[]){
    const group=el('div','pk-example');
    for(const code of codes.split(' ')){
      const tile=card(code);
      if(lit.includes(code)) tile.classList.add('lit');
      group.append(tile);
    }
    return group;
  }
  function help(hands){
    $('#pk-heading').textContent=hands?'Manos de mayor a menor':'Aprende a jugar';
    pages.replaceChildren();
    if(hands){
      guide.forEach(([name,codes,desc],i)=>{
        const row=el('div','pk-rule');
        row.dataset.name=name;
        const text=el('div','');
        text.append(el('strong','',(i+1)+'. '+name),el('div','',desc));
        row.append(example(codes),text);
        pages.append(row);
      });
    }else{
      lessons.forEach(([title,desc],i)=>{
        const block=el('div','pk-lesson');
        block.append(el('strong','',(i+1)+'. '+title),el('div','',desc));
        if(title==='Un ejemplo') block.append(example('Ah Kc Kh 9s 3d',['Kc','Kh']));
        pages.append(block);
      });
    }
    book.showModal();
    pages.scrollTop=0;
    showTime();
  }
  $('.pk-hands').onclick=()=>help(true);
  $('.pk-learn').onclick=()=>help(false);
  $('.pk-return').onclick=()=>book.close();
  const buy=$('.pk-buy input');
  $('.pk-max').onclick=()=>{buy.value=buy.max;};
  function chooseEntry(s){
    confirmExit=false;
    $('.pk-buy').hidden=false;
    buy.min=s.entry;
    buy.max=s.balance;
    buy.value=s.entry;
    $('dialog h2').textContent=s.phase==='end'?'¿Otra mano?':'Elige tu entrada';
    $('dialog p').textContent='Disponible: '+fmt(s.balance)+' botones. Puedes perder toda tu entrada.'+
      (s.phase==='end'?' Si nadie más confirma, recuperas la reserva.':'');
    $('.pk-yes').textContent='Reservar entrada';
    dialog.showModal();
    showTime();
  }
  function animateTable(s,previous){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const stage=$('.pk-effects'),seats=[...root.querySelectorAll('.pk-seat')];
    const fresh=!previous||previous.phase==='waiting'||(previous.phase==='end'&&s.phase!=='end');
    const fly=(from,to,delay,kind)=>{
      const a=from.getBoundingClientRect(),b=to.getBoundingClientRect(),r=stage.getBoundingClientRect();
      const zoom=r.width/stage.offsetWidth;
      const x=(a.left+a.width/2-r.left)/zoom,y=(a.top+a.height/2-r.top)/zoom;
      const dx=(b.left+b.width/2-a.left-a.width/2)/zoom,dy=(b.top+b.height/2-a.top-a.height/2)/zoom;
      const chip=el('div','pk-fly '+kind);
      stage.append(chip);
      chip.style.left=x+'px';chip.style.top=y+'px';
      const move=chip.animate([
        {transform:'translate(-50%,-50%) scale(.5)',opacity:0},
        {transform:'translate('+dx*.48+'px,'+(dy*.48-24)+'px) rotate(180deg)',opacity:1,offset:.48},
        {transform:'translate('+dx+'px,'+dy+'px) rotate(360deg) scale(.6)',opacity:0}
      ],{delay,duration:570,easing:'ease-in-out',fill:'both'});
      move.onfinish=()=>chip.remove();
    };
    const pot=$('.pk-pot');
    if(previous && s.phase!==previous.phase){
      pot.animate([{scale:'1'},{scale:'1.18',background:'#fffdf0'},{scale:'1'}],450);
    }
    const chips=(a,b,delay)=>{for(let i=0;i<4;i++)fly(a,b,delay+i*65,'coin');};
    if(s.phase==='waiting'){
      if(previous?.players.length!==seats.length) seats.at(-1)?.animate([{scale:'.8',opacity:0},{scale:'1',opacity:1}],350);
      return;
    }
    if(fresh && s.phase==='pre'){
      seats.forEach((seat,i)=>{
        for(let c=0;c<2;c++)fly(pot,seat,i*65+c*340,'deal');
        if(s.phase==='pre'&&s.players[i].bet)chips(seat,pot,600);
      });
    }
    const events=(s.events||[]).filter(e=>!previous?.events?.some(old=>old.id===e.id));
    if(!fresh) events.forEach((e,i)=>{
      const seat=seats[e.seat];
      const delay=i*180;
      const label=e.action==='fold'?'Se retira':e.allin?'¡Todo dentro!':e.action==='raise'?'Apuesta +'+fmt(e.amount):e.amount?'Iguala +'+fmt(e.amount):'Pasa';
      const bubble=el('span','pk-bubble',label);
      seat.append(bubble);
      bubble.animate([{opacity:0,translate:'0 6px'},{opacity:1,offset:.12},{opacity:1,offset:.72},{opacity:0,translate:'0 -10px'}],{duration:1250,delay,fill:'both'}).onfinish=()=>bubble.remove();
      if(e.action==='fold'){
        fly(seat,pot,delay,'deal');fly(seat,pot,delay+85,'deal');
      }else if(e.amount)chips(seat,pot,delay);
      else seat.animate([{scale:'1'},{scale:'1.12'},{scale:'1'}],{delay,duration:350});
    });
    const old=fresh?0:previous.board.length;
    root.querySelectorAll('.pk-board .pk-card:not(.blank)').forEach((tile,i)=>{
      if(i>=old)tile.animate([{opacity:0,transform:'perspective(250px) rotateY(100deg) translateY(-18px)'},{opacity:1,transform:'none'}],{duration:450,delay:(i-old)*140,fill:'backwards'});
    });
    if(s.phase==='end'&&previous?.phase!=='end'){
      seats.forEach((seat,i)=>{
        if(!s.players[i].award)return;
        chips(pot,seat,650);
        seat.animate([{scale:'1'},{scale:'1.12',boxShadow:'0 0 26px #ffce43'},{scale:'1'}],{delay:600,duration:720,iterations:2});
      });
      for(let i=0;i<38;i++){
        const bit=el('i','pk-confetti');
        bit.style.left=(i*37%100)+'%';
        bit.style.background=['#ffcb45','#fb77a7','#72dbc8','#a076e6'][i%4];
        stage.append(bit);
        bit.animate([{transform:'rotate(0deg)',opacity:0},{opacity:1,offset:.1},{transform:'translateY('+stage.offsetHeight+'px) rotate(610deg)',opacity:0}],{duration:1300+i%5*180,delay:400+i*25,fill:'both'}).onfinish=()=>bit.remove();
      }
    }
  }

  const resize=()=>$('.pk-effects').replaceChildren();
  window.addEventListener('resize',resize);
  function exit(){
    window.removeEventListener('resize',resize);
    ended=true;
    clearInterval(timer);
    root.remove();
    close();
  }
  $('.pk-exit').onclick=()=>{
    if(pending)return;
    const me=state?.players.find(p=>p.me);
    if(state?.reserved || (me && state.phase==='waiting')) return update('leave',null,true);
    if(me && !me.fold && state.phase!=='end'){
      confirmExit=true;
      $('.pk-buy').hidden=true;
      $('dialog h2').textContent='¿Volver a Juegos?';
      $('dialog p').textContent='Tu mano seguirá activa aunque salgas. Puedes regresar desde Póker.';
      $('.pk-yes').textContent='Volver a Juegos';
      return dialog.showModal();
    }
    exit();
  };
  $('.pk-no').onclick=()=>dialog.close();
  $('.pk-yes').onclick=()=>{
    if(!confirmExit&&!buy.reportValidity())return;
    dialog.close();
    if(confirmExit)exit();else update('join');
  };
  function showTime(){
    if(!state)return;
    const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    if(dialog.open&&!confirmExit){
      $('.pk-limit').textContent='Mínimo '+fmt(state.entry)+(state.phase==='end'?' · Revancha en '+left+' s':'');
      if(state.phase==='end'&&!left){dialog.close();update();}
    }
    if(book.open){
      const me=state.players.find(p=>p.me);
      const turn=state.players[state.turn]?.me;
      $('.pk-notice').textContent=(me?.myHand?'Tu mano: '+me.myHand+' · ':'')+
        (turn?'¡Tu turno! Quedan '+left+' s':state.phase==='waiting'?'Puedes mirar gratis antes de jugar.':'La partida continúa mientras lees.');
      for(const row of pages.querySelectorAll('.pk-rule')) row.classList.toggle('current',row.dataset.name===me?.myHand);
    }
    $('.pk-label').textContent=stages[state.phase]+(left?' · '+left+' s':'');

  }
  function render(s){
    const ps=s.players, mine=ps.findIndex(p=>p.me), me=ps[mine];
    const waiting=s.phase==='waiting', done=s.phase==='end';
    const seats=$('.pk-seats'), info=$('.pk-info');
    seats.replaceChildren();
    controls.replaceChildren();
    $('.pk-bank span').textContent=fmt(s.balance);
    const pot=ps.reduce((n,p)=>n+p.spent,0);
    $('.pk-pot').textContent=waiting?ps.length+' de 6 asientos':'Bote · '+fmt(pot);
    function visibleCard(code){
      const tile=card(code);
      if(me?.lit?.includes(code)) tile.classList.add('lit');
      return tile;
    }
    $('.pk-board').replaceChildren(...Array.from({length:5},(_,i)=>visibleCard(s.board[i])));
    showTime();
    const layouts=[[0],[0],[0,3],[0,2,4],[0,1,3,5],[0,1,2,4,5],[0,1,2,3,4,5]];
    const occupied=new Set();
    ps.forEach((p,i)=>{
      const slot=layouts[ps.length][(i-Math.max(mine,0)+ps.length)%ps.length];
      occupied.add(slot);
      const seat=el('div','pk-seat place'+slot+(p.fold?' folded':'')+(p.award?' won':s.turn===i?' active':''));
      const avatar=el('img','');avatar.alt='';
      avatar.onerror=()=>{avatar.onerror=null;avatar.src='/atelier/conejita-nube.png';};
      avatar.src=p.avatar||'/atelier/conejita-nube.png';
      const caption=el('div','pk-caption');
      caption.append(el('span','',(p.me?'Tú · ':'')+p.name),el('strong','',fmt((p.entry??s.entry)-p.spent+(p.award||0))));
      seat.append(avatar,caption);
      if(!waiting && !i) seat.append(el('span','pk-dealer','D'));
      if(!waiting && !p.fold){
        const cards=el('div','pk-hand'+(p.cards?' revealed':''));
        cards.append(...(p.cards||['back','back']).map(p.me?visibleCard:card));
        seat.append(cards);
      }
      if(!waiting) {
        const net=(p.award||0)-p.spent;
        const tag=done?(net>0?'+':'')+fmt(net)+' neto':p.fold?'Retiro':p.spent===(p.entry??s.entry)?'Todo dentro':p.bet?'Apuesta '+fmt(p.bet):'';
        if(tag) seat.append(el('span','pk-tag',tag));
      }
      seats.append(seat);
    });
    for(let i=0;i<6;i++) if(!occupied.has(i)) seats.append(el('span','pk-empty place'+i,'Libre'));
    if(waiting){
      info.textContent=me?(ps.length>1?'Reparto automático al terminar la cuenta atrás.':'Esperando rival. Si nadie entra, recuperas tu entrada.'):'Mesa pública · Ciegas 10 / 20 · Una mano por entrada';
      if(me) button('Salir y recuperar '+fmt(me.entry??s.entry),()=>update('leave'));
      else if(ps.length<6){
        const join=button('Sentarme · Desde '+fmt(s.entry)+' botones',()=>chooseEntry(s),'primary');
        join.disabled=s.balance<s.entry;
        if(join.disabled) info.textContent='Saldo insuficiente. Puedes mirar la mesa gratis.';
      }else info.textContent='Mesa completa · Estás mirando';
    }else if(done){
      info.textContent=ps.filter(p=>p.award).map(p=>p.name+' · '+(p.hand||'Victoria por retirada')+' · '+fmt(p.award)+' del bote').join(' / ');
      controls.textContent=me?'Apostaste '+fmt(me.spent)+' · Cobraste '+fmt(me.award||0)+' · Neto '+((me.award||0)>me.spent?'+':'')+fmt((me.award||0)-me.spent):'';
      if(s.reserved)button('Cancelar · Recuperar '+fmt(s.reserved),()=>update('leave'));
      else if(s.ready<6){
        const again=button('Jugar otra · '+s.ready+'/6',()=>chooseEntry(s),'primary');
        again.disabled=s.balance<s.entry;
        if(again.disabled)again.textContent='Saldo insuficiente';
      }
      if(s.reserved) info.textContent+=' · '+s.ready+' para la revancha';

    }else if(mine===s.turn){
      const available=(me.entry??s.entry)-me.spent, due=Math.min(available,s.price-me.bet), cap=available+me.bet;
      info.textContent='Tu turno · '+(due?'Igualar cuesta '+fmt(due)+' botones':'Puedes pasar gratis');
      button('Retirarme',()=>update('fold'));
      button(due?(due===available?'Todo · ':'Igualar ')+fmt(due):'Pasar',()=>update('call'),'primary');
      if(s.price<cap && s.canRaise!==false){
        const input=el('input','');
        input.required=true;input.type='number';input.min=Math.min(cap,s.price+s.step);input.max=cap;input.value=input.min;
        input.setAttribute('aria-label','Apuesta total de esta ronda');
        button(s.price?'Subir a':'Apostar',()=>{if(input.reportValidity())update('raise',input.valueAsNumber);});
        controls.append(input);
        button('Todo',()=>{input.value=cap;input.focus();});
      }
    }else{
      info.textContent='Turno de '+ps[s.turn].name;
      controls.textContent=me?(me.fold?'Te retiraste de esta mano.':'Tus cartas solo las ves tú.'):'Estás mirando · Podrás sentarte en la próxima mano.';
    }
    if(me?.myHand&&!done){
      info.prepend(el('span','pk-current','Tu mano: '+me.myHand));
    }
  }
  async function update(action,target,leave=false){
    if(ended||(!action && (pending||reading||dialog.open||document.hidden)))return;
    if(!action)reading=true;
    if(action && pending)return;
    const id=++generation;
    if(action){pending=true;root.classList.add('sending');}
    try{
      const res=await fetch('/api/cami/poker',{cache:'no-store',signal:AbortSignal.timeout(10000),
        ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,target,revision:state.revision,entry:action==='join'?buy.valueAsNumber:undefined,replay:state.replay})}:{})});
      const data=await res.json();
      if(ended||id!==generation)return;
      if(!res.ok) throw new Error(data.error||'No se pudo actualizar la mesa.');
      if(leave)return exit();
      deadline=Date.now()+data.left*1000;
      if(action||data.revision!==state?.revision||data.balance!==state?.balance){
        const previous=state;
        state=data;
        render(data);
        animateTable(data,previous);
      }
      $('.pk-error').textContent='';
    }catch(error){
      if(!ended&&id===generation) $('.pk-error').textContent=error.message;
    }finally{
      if(!action)reading=false;
      if(action){pending=false;root.classList.remove('sending');}
    }
  }
  update();
  let tick=0;
  timer=setInterval(()=>{showTime();if(++tick%2===0 || (state?.phase==='end' && Date.now()>=deadline))update();},1000);
}

