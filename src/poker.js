const stages={waiting:'Mesa abierta',pre:'Preflop',flop:'Flop',turn:'Turn',river:'River',end:'Resultados'};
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

export function openPoker(close){
  const root=el('div','poker');
  root.innerHTML=`
    <header><button class="pk-exit">‹ Juegos</button><div>Póker <span>Texas Hold’em</span></div>
    <div class="pk-bank"><img src="/atelier/saldo/botones.png" alt="Botones"><span>…</span></div></header>
    <div class="pk-stage"><div class="pk-felt"></div>
      <div class="pk-center"><div class="pk-pot"></div><div class="pk-board"></div>
      <div class="pk-label"></div></div><div class="pk-seats"></div>
    </div>
    <div class="pk-info" role="status">Conectando con Cami…</div>
    <div class="pk-controls"></div><div class="pk-error" role="alert"></div>
    <dialog><h2>Sentarte a jugar</h2><p></p>
      <p>Ciegas de 10 y 20. Tienes 35 segundos por turno. Si no respondes, pasas o te retiras si hay una apuesta. Salir del menú no detiene la mano.</p>
      <button class="pk-no">Cancelar</button> <button class="pk-yes primary">Reservar entrada</button>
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
  function exit(){
    ended=true;
    clearInterval(timer);
    root.remove();
    close();
  }
  $('.pk-exit').onclick=()=>{
    if(pending)return;
    const me=state?.players.find(p=>p.me);
    if(me && state.phase==='waiting') return update('leave',null,true);
    if(me && !me.fold && state.phase!=='end'){
      confirmExit=true;
      $('dialog h2').textContent='¿Volver a Juegos?';
      $('dialog p').textContent='Tu mano seguirá activa aunque salgas. Puedes regresar desde Póker.';
      $('.pk-yes').textContent='Volver a Juegos';
      return dialog.showModal();
    }
    exit();
  };
  $('.pk-no').onclick=()=>dialog.close();
  $('.pk-yes').onclick=()=>{dialog.close();if(confirmExit)exit();else update('join');};
  function showTime(){
    if(!state)return;
    const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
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
    $('.pk-board').replaceChildren(...Array.from({length:5},(_,i)=>card(s.board[i])));
    showTime();
    const layouts=[[0],[0],[0,3],[0,2,4],[0,1,3,5],[0,1,2,4,5],[0,1,2,3,4,5]];
    const occupied=new Set();
    ps.forEach((p,i)=>{
      const slot=layouts[ps.length][(i-Math.max(mine,0)+ps.length)%ps.length];
      occupied.add(slot);
      const seat=el('div','pk-seat place'+slot+(p.fold?' folded':'')+(p.award?' won':s.turn===i?' active':''));
      const avatar=el('img','');avatar.alt='';avatar.src=p.avatar;
      const caption=el('div','pk-caption');
      caption.append(el('span','',(p.me?'Tú · ':'')+p.name),el('strong','',fmt(s.entry-p.spent+(p.award||0))));
      seat.append(avatar,caption);
      if(!waiting && !i) seat.append(el('span','pk-dealer','D'));
      if(!waiting && !p.fold){
        const cards=el('div','pk-hand'+(p.cards?' revealed':''));
        cards.append(...(p.cards||['back','back']).map(card));
        seat.append(cards);
      }
      if(!waiting) {
        const net=(p.award||0)-p.spent;
        const tag=done?(net>0?'+':'')+fmt(net)+' neto':p.fold?'Retiro':p.spent===s.entry?'Todo dentro':p.bet?'Apuesta '+fmt(p.bet):'';
        if(tag) seat.append(el('span','pk-tag',tag));
      }
      seats.append(seat);
    });
    for(let i=0;i<6;i++) if(!occupied.has(i)) seats.append(el('span','pk-empty place'+i,'Libre'));
    if(waiting){
      info.textContent=me?(ps.length>1?'Reparto automático al terminar la cuenta atrás.':'Esperando rival. Si nadie entra, recuperas tu entrada.'):'Mesa pública · Ciegas 10 / 20 · Una mano por entrada';
      if(me) button('Salir y recuperar '+fmt(s.entry),()=>update('leave'));
      else if(ps.length<6){
        const join=button('Sentarme · '+fmt(s.entry)+' botones',()=>{
          confirmExit=false;
          $('dialog h2').textContent='Sentarte a jugar';
          $('.pk-yes').textContent='Reservar entrada';
          $('dialog p').textContent='Se reservan '+fmt(s.entry)+' botones de tu saldo. Puedes perderlos todos. Si sales antes del reparto, se devuelven íntegros.';
          dialog.showModal();
        },'primary');
        join.disabled=s.balance<s.entry;
        if(join.disabled) info.textContent='Saldo insuficiente. Puedes mirar la mesa gratis.';
      }else info.textContent='Mesa completa · Estás mirando';
    }else if(done){
      info.textContent=ps.filter(p=>p.award).map(p=>p.name+' · '+(p.hand||'Victoria por retirada')+' · '+fmt(p.award)+' del bote').join(' / ');
      controls.textContent=me?'Apostaste '+fmt(me.spent)+' · Cobraste '+fmt(me.award||0)+' · Neto '+((me.award||0)>me.spent?'+':'')+fmt((me.award||0)-me.spent):'La mesa se abrirá de nuevo en breve.';
    }else if(mine===s.turn){
      const due=s.price-me.bet, cap=s.entry-me.spent+me.bet;
      info.textContent=(me.myHand?me.myHand+' · ':'')+'Tu turno · Llevas '+fmt(me.spent)+' botones en el bote';
      button('Retirarme',()=>update('fold'));
      button(due?'Igualar '+fmt(due):'Pasar',()=>update('call'),'primary');
      if(s.price<cap){
        const input=el('input','');
        input.required=true;input.type='number';input.min=Math.min(cap,s.price+s.step);input.max=cap;input.value=input.min;
        input.setAttribute('aria-label','Apuesta total de esta ronda');
        button(s.price?'Subir a':'Apostar',()=>{if(input.reportValidity())update('raise',input.valueAsNumber);});
        controls.append(input);
        button('Todo',()=>{input.value=cap;input.focus();});
      }
    }else{
      info.textContent='Turno de '+ps[s.turn].name;
      controls.textContent=me?(me.fold?'Te retiraste de esta mano.':me.myHand||'Tus cartas solo las ves tú.'):'Estás mirando · Podrás sentarte en la próxima mano.';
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
        ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,target,revision:state.revision,entry:state.entry})}:{})});
      const data=await res.json();
      if(ended||id!==generation)return;
      if(!res.ok) throw new Error(data.error||'No se pudo actualizar la mesa.');
      if(leave)return exit();
      deadline=Date.now()+data.left*1000;
      if(action||data.revision!==state?.revision||data.balance!==state?.balance){
        state=data;render(data);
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
  timer=setInterval(()=>{showTime();if(++tick%2===0)update();},1000);
}
