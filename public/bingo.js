'use strict';
const bingoGame = (() => {
  const letters = 'BINGO';
  let view, draft, draftRound, shownBall, winnerRound, rewardedRound;
  let sceneRound, sceneBall, presentationTimer;
  const node = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  const label = value => letters[Math.floor((value - 1) / 15)] + ' · ' + value;
  function action(type, values = {}) { if (view) send(type, { round: view.round, ...values }); }
  function equal(a, b) { return [...a].sort((x,y)=>x-y).join(',') === [...b].sort((x,y)=>x-y).join(','); }
  function patternGrid(mount, cells, editing) {
    mount.replaceChildren(...Array.from({ length:25 }, (_, cell) => {
      const button = node(editing ? 'button' : 'span', cell === 12 ? '★' : '', 'bingo-pattern-cell');
      button.classList.toggle('selected', cells.includes(cell));
      button.setAttribute('aria-label', 'Fila '+(Math.floor(cell/5)+1)+', columna '+(cell%5+1)+(cells.includes(cell)?', seleccionada':', sin seleccionar'));
      if (editing) {
        button.type = 'button';
        button.setAttribute('aria-label', 'Fila '+(Math.floor(cell/5)+1)+', columna '+(cell%5+1));
        button.setAttribute('aria-pressed', String(cells.includes(cell)));
        button.onclick = () => {
          draft = draft.includes(cell) ? draft.filter(i=>i!==cell) : [...draft,cell];
          $('bingo-preset').value='custom';
          drawEditor();
        };
      }
      return button;
    }));
  }
  function drawEditor() {
    patternGrid($('bingo-pattern-editor'), draft, true);
    const changed = view.mode!=='classic' && !equal(draft, view.pattern);
    $('bingo-save-pattern').disabled = !changed || !draft.some(cell=>cell!==12);
    $('bingo-start').disabled = changed || $('bingo-rule-mode').value !== (view.mode ?? 'pattern') || settingsChanged() || state.members.filter(m=>m.online!==false).length<2;
    $('bingo-pattern-help').textContent = changed ? 'Guarda la figura para que todos la vean antes de empezar.' : 'Figura guardada. Se repartirá un cartón distinto por persona.';
  }
  let prizeRows = [];
  function resizePrizes() {
    const count = Number($('bingo-rounds').value);
    if (!Number.isInteger(count) || count < 1 || count > 20) return;
    while (prizeRows.length < count) {
      const i = prizeRows.length;
      const row = node('div', undefined, 'bingo-prize-row');
      const select = node('select'), amount = node('input'), label = node('label', 'Ronda ' + (i+1));
      const suffix = i ? '-' + (i+1) : '';
      label.htmlFor = select.id = 'bingo-prize-item' + suffix;
      const currency = node('option','Botones');
      currency.value = '';
      const manual = node('option','Personalizada');
      manual.value = ':custom';
      select.append(currency,manual);
      for (const special of [true,false]) {
        const group = node('optgroup');
        group.label = special ? 'Objetos especiales' : 'Coleccionables';
        for (const item of (view.items ?? []).filter(x=>Boolean(x.special)===special).sort((a,b)=>a.name.localeCompare(b.name,'es'))) {
          const option = node('option',item.name + (item.voucher ? ' · Vale' : ''));
          option.value = item.id;
          group.append(option);
        }
        if (group.children.length) select.append(group);
      }
      const saved = view.prizes?.[i] ?? view;
      select.value = saved.customPrize ? ':custom' : saved.prizeItem?.id ?? '';
      const description = node('label','Premio de entrega manual');
      const custom = node('input');
      Object.assign(custom,{type:'text',maxLength:100,required:true,placeholder:'Ej. Un mes de Nitro',value:saved.customPrize ?? ''});
      description.append(custom);
      const field = node('label','Cantidad de botones');
      field.id = 'bingo-amount' + suffix;
      Object.assign(amount,{id:'bingo-prize'+suffix,type:'number',min:0,max:1000000,step:1,required:true,value:saved.prizeItem ? 1000 : saved.prize});
      field.append(amount);
      select.oninput = ()=>{
        field.hidden = Boolean(select.value);
        description.hidden = select.value !== ':custom';
      };
      select.oninput();
      label.append(select);
      row.append(label,field,description);
      prizeRows.push({row,select,amount,custom});
      $('bingo-prizes').append(row);
    }
    prizeRows.forEach(({row},i)=>{row.hidden=i>=count;});
  }
  function chosenPrizes() {
    return prizeRows.slice(0,Number($('bingo-rounds').value)).map(({select,amount,custom})=>({
      prize:select.value ? 0 : amount.valueAsNumber, itemId:select.value === ':custom' ? null : select.value || null,
      customPrize:select.value === ':custom' ? custom.value.trim() : null
    }));
  }
  function settingsChanged() {
    if (!view.host || view.phase !== 'waiting' || view.roundIndex !== 1) return false;
    return Number($('bingo-rounds').value)!==view.totalRounds || chosenPrizes().some(({prize,itemId,customPrize},i)=>{
      const saved=view.prizes?.[i] ?? view;
      return customPrize !== (saved.customPrize ?? null) || prize !== saved.prize || itemId !== (saved.prizeItem?.id ?? null);
    });
  }
  function renderNearby() {
    const nearby = view.nearby ?? [];
    $('bingo-nearby').querySelector('.bingo-nearby-note').textContent = view.mode==='classic' ? 'Según los números que faltaban para completar su mejor fila, columna o diagonal. En empates se muestran hasta dos cartones.' : 'Según los números de la figura que faltaban por salir al cantarse Bingo. En empates se muestran hasta dos cartones.';
    $('bingo-nearby').hidden = nearby.length === 0;
    $('bingo-nearby-cards').replaceChildren(...nearby.map(person => {
      const panel = node('article', undefined, 'bingo-nearby-ticket');
      const identity = node('div', undefined, 'bingo-nearby-person');
      const avatar = node('img');
      avatar.src = person.avatar || '/atelier/dona-algodon.png';
      avatar.alt = 'Avatar de '+person.name;
      avatar.width = avatar.height = 48;
      avatar.onerror = () => { avatar.onerror = null; avatar.src='/atelier/dona-algodon.png'; };
      const info = node('div');
      info.append(node('h4',person.name),node('p',person.missing===0 ? 'Todos sus números habían salido' :
        person.missing===1 ? 'Le faltaba 1 número' : 'Le faltaban '+person.missing+' números'));
      if (person.tied) info.append(node('small','Empate en cercanía'));
      identity.append(avatar,info);
      const heading = node('div',undefined,'bingo-card-heading');
      heading.setAttribute('aria-hidden','true');
      heading.append(...Array.from(letters,letter=>node('b',letter)));
      const card = node('div',undefined,'bingo-card');
      card.append(...person.card.map((value,cell)=>{
        const required = cell!==12 && (person.pattern ?? view.pattern).includes(cell);
        const called = view.called.includes(value);
        const tile = node('span',cell===12?'★':String(value),'bingo-cell');
        tile.classList.toggle('required',required);
        tile.classList.toggle('bingo-nearby-drawn',required && called);
        tile.classList.toggle('bingo-nearby-missing',required && !called);
        tile.setAttribute('aria-label',cell===12?'Centro libre':label(value)+(required ? ', necesaria para la figura, '+(called?'ya había salido':'faltaba por salir'):''));
        return tile;
      }));
      const legend = node('p','Verde: ya salió · Dorado: faltaba por salir','bingo-nearby-legend');
      const paper=node('div',undefined,'bingo-paper');
      paper.append(heading,card);
      panel.append(identity,paper,legend);
      return panel;
    }));
  }
  function renderWinner() {
    const winner = view.winner;
    const finished = Boolean(winner);
    $('bingo-result').hidden = !finished;
    $('bingo-playing-layout').hidden = finished;
    $('bingo-bottom').hidden = finished;
    if (!finished) return;
    $('bingo-reset').hidden = !view.host || view.roundIndex >= view.totalRounds;
    $('bingo-match-ended').hidden = view.roundIndex < view.totalRounds;
    if (winnerRound !== view.round) {
      winnerRound = view.round;
      const winners = view.winners ?? [];
      $('bingo-summary').hidden = !winners.length;
      $('bingo-winners').replaceChildren(...winners.map(({round, name, item, buttons}) => {
        const row = node('li');
        const prize = item ?? (buttons ? buttons.toLocaleString('es-ES') + ' Botones' : 'Sin premio');
        row.append(node('span', 'Ronda ' + round), node('strong', name), node('b', prize));
        return row;
      }));
      const avatar = node('img');
      avatar.src = winner.avatar || '/atelier/dona-algodon.png';
      avatar.alt = 'Avatar de '+winner.name;
      avatar.width = avatar.height = 128;
      avatar.onerror = () => { avatar.onerror = null; avatar.src='/atelier/dona-algodon.png'; };
      $('bingo-winner-identity').replaceChildren(avatar);
      $('bingo-winner').textContent = winner.name;
      const proof = winner.pattern ?? view.pattern;
      const required = proof.filter(i=>i!==12).length;
      $('bingo-winner-proof').textContent = (view.mode==='classic'?'Línea completada: ':'Figura completada: ')+required+' de '+required+' casillas verificadas.';
      $('bingo-winner-card').replaceChildren(...winner.card.map((value,cell)=>{
        const tile=node('span',cell===12?'★':String(value),'bingo-cell');
        tile.classList.toggle('required',cell!==12 && proof.includes(cell));
        tile.classList.toggle('marked',cell===12 || proof.includes(cell));
        tile.setAttribute('aria-label',cell===12?'Centro libre':label(value)+(proof.includes(cell)?', línea o figura completada':''));
        return tile;
      }));
      renderNearby();
      const confetti=$('bingo-result').querySelector('.bingo-confetti');
      confetti.replaceChildren(...Array.from({length:26},(_,i)=>{const piece=node('i');piece.style.setProperty('--i',i);return piece;}));
      fadeGame($('bingo-result'),650);
      $('bingo').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
    }
    prizeIcon($('bingo-award-art'));
    const reward = view.reward;
    const paid = reward?.payouts?.[winner.id];
    if (view.customPrize) {
      $('bingo-prize-status').textContent = view.customPrize + ' · Entrega manual por el anfitrión.';
    } else if (view.prizeItem) {
      const status = reward?.payouts ? (view.prizeItem.voucher ? 'Vale entregado. Canjéalo en /tienda → Objetos especiales.' : 'Entregado en el inventario del ganador.') :
        ['failed','skipped'].includes(reward?.status) ? 'El equipo debe revisar la entrega.' : 'Entregando el objeto…';
      $('bingo-prize-status').textContent = view.prizeItem.name + ' · ' + status;
    } else $('bingo-prize-status').textContent = !view.prize ? 'Ronda sin premio.' : paid ?
      new Intl.NumberFormat('es').format(paid)+' Botones abonados al ganador.' :
      new Intl.NumberFormat('es').format(view.prize)+' Botones para el ganador · '+(reward?.status==='failed'?'El abono necesita revisión del equipo.':reward?.status==='skipped'?'No se pudo tramitar el abono.':'Tramitando el abono…');
    if (paid && winner.id===self && rewardedRound!==view.round) {
      rewardedRound=view.round;
      api('/api/cami/saldo').then(data=>updateHeaderBalance(data.balance)).catch(()=>{});
    }
  }
  function prizeIcon(mount) {
    const item = view.prizeItem;
    const src = item?.id === 'atelier-099' ? '/atelier/booster-roles/icono.png' :
      item ? badgeImage(item) : view.prize ? '/atelier/saldo/botones.png' : null;
    mount.hidden = !(item || view.prize || view.customPrize);
    if (mount.dataset.icon === (src || item?.symbol || '🎁')) return;
    mount.dataset.icon = src || item?.symbol || '🎁';
    if (!src) return mount.replaceChildren(node('span',item?.symbol || '🎁'));
    const image = node('img');
    image.alt = '';
    image.onerror = ()=>{if (image.parentNode === mount) mount.replaceChildren(node('span','🎁'));};
    image.src = src;
    mount.replaceChildren(image);
  }
  function roundPrizes() {
    $('bingo-prize-title').textContent = 'Premio de la ronda ' + view.roundIndex;
    $('bingo-current-prize').textContent = view.customPrize ? view.customPrize + ' · Entrega manual' :
      view.prizeItem?.name ?? (view.prize ? view.prize.toLocaleString('es-ES')+' Botones' : 'Sin premio');
    prizeIcon($('bingo-current-icon'));
    const prev = view.previous;
    $('bingo-last-win').hidden = !prev;
    if (prev) $('bingo-last-detail').textContent = prev.name+' · '+(prev.item ?? (prev.buttons ? prev.buttons.toLocaleString('es-ES')+' Botones' : 'Sin premio'));
  }
  function members() {
    if (!state?.bingo) return;
    $('bingo-room-name').textContent = state.title || 'Bingo del Atelier';
    $('bingo-member-count').textContent = state.members.filter(m=>m.online!==false).length + ' / 20';
    $('bingo-members').replaceChildren(...state.members.map(member => {
      const item = node('li');
      const photo = node('img');
      photo.alt = '';
      photo.onerror = ()=>{photo.onerror=null;photo.src='/atelier/dona-algodon.png';};
      photo.src = member.avatar || '/atelier/dona-algodon.png';
      item.append(photo,node('span',member.name+(member.id===state.host?' · Anfitrión':'')+(member.online===false?' · Reconectando':'')));
      item.title=item.textContent;
      item.setAttribute('aria-label',item.title);
      if (member.id===self) item.append(node('small','Tú'));
      return item;
    }));
  }
  let closeTimer;
  function updateClosingTime() {
    if (closeTimer) clearInterval(closeTimer);
    const timer = $('bingo-countdown');
    timer.hidden = !view.closesAt;
    if (timer.hidden) return;
    const remaining = view.closesAt - view.now;
    const start = performance.now();
    const tick = () => {
      const seconds = Math.max(0,Math.ceil((remaining - (performance.now()-start))/1000));
      timer.textContent = seconds ? 'Cierre en '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0') : 'Cerrando sala…';
      if (!seconds) clearInterval(closeTimer);
    };
    closeTimer = setInterval(tick, 1000);
    tick();
  }
  function render(next) {
    const changedRound = view && view.round !== next.round;
    view = next;
    $('bingo').dataset.phase = view.phase;
    $('bingo-room-head').dataset.round = 'Ronda '+view.roundIndex+' de '+view.totalRounds;
    updateClosingTime();
    roundPrizes();
    members();
    if (draftRound !== view.round) { draftRound=view.round;draft=[...view.pattern];shownBall=undefined;$('bingo-preset').value='custom';$('bingo-rounds').value=view.totalRounds;
      prizeRows = [];
      $('bingo-prizes').replaceChildren();
    }
    if (view.host && view.phase==='waiting' && view.roundIndex===1 && !prizeRows.length) resizePrizes();
    const classic=view.mode==='classic';
    $('bingo-rule-mode').value=view.mode ?? 'pattern';
    $('bingo-pattern-controls').hidden=classic;
    $('bingo-classic-help').hidden=!classic;
    $('bingo-pattern-preview').hidden=classic;
    $('bingo-rule-summary').hidden=!classic;
    $('bingo-rule-title').textContent=classic?'Bingo clásico':'Figura requerida';
    $('bingo-required-legend').textContent=classic?'El borde orienta hacia tu línea más cercana. Puedes ganar con cualquier fila, columna o diagonal.':'El borde indica las casillas necesarias para ganar.';
    $('bingo-phase').hidden = view.phase === 'playing';
    $('bingo-phase').textContent = view.phase === 'playing' ? '' : (classic?'Bingo clásico · ':'')+'Ronda '+view.roundIndex+' de '+view.totalRounds+' · '+({waiting:'El anfitrión prepara la figura y reparte los cartones.',finished:'Ronda terminada.'})[view.phase];
    patternGrid($('bingo-pattern-preview'), view.pattern, false);
    $('bingo-host-setup').hidden = !view.host || view.phase!=='waiting';
    $('bingo-stage').hidden = view.host && view.phase==='waiting';
    $('bingo-match-settings').hidden = view.roundIndex !== 1;
    if (!settingsChanged()) $('bingo-settings-status').textContent='Configuración guardada: premio por ronda.';
    if (view.host && view.phase==='waiting') drawEditor();
    $('bingo-draw').hidden = !view.host || view.phase!=='playing';
    $('bingo-draw').disabled = view.drawing || view.remaining===0;
    $('bingo-draw').textContent = view.drawing ? 'Sacando bola…' : 'Sacar una bola';
    $('bingo-reset').hidden = true;
    $('bingo-board-heading').textContent = view.winner ? 'Números del cartón ganador' : 'Números que han salido';
    $('bingo-revealed-count').textContent = view.called.length+' / 75 bolas';
    const ball=$('bingo-ball');
    const theatre=$('bingo-theatre');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (sceneRound!==view.round) {
      sceneRound=view.round;sceneBall=view.last;
      clearTimeout(presentationTimer);
      theatre.dataset.scene=view.drawing?'drawing':view.last?'shown':'idle';
    } else if (view.drawing) {
      clearTimeout(presentationTimer);
      theatre.dataset.scene='drawing';
    } else if (view.last!==sceneBall) {
      clearTimeout(presentationTimer);sceneBall=view.last;
      theatre.dataset.scene=reduced?'shown':'revealing';
      if (!reduced) presentationTimer=setTimeout(()=>{
        if (view.round===sceneRound && !view.drawing && !view.winner) theatre.dataset.scene='shown';
      },550);
    } else if (view.winner) {
      clearTimeout(presentationTimer);
    }
    ball.classList.toggle('drawing',view.drawing);
    ball.dataset.empty=String(!view.last);
    ball.dataset.column = view.last ? letters[Math.floor((view.last-1)/15)] : 'B';
    $('bingo-ball-label').textContent = view.drawing ? '…' : view.last ? label(view.last) : 'BINGO';
    theatre.querySelector('.bingo-cami-number').textContent=view.last && !view.drawing ? String(view.last) : '';
    if (!view.drawing && view.last!==null && view.last!==shownBall && !reduced) { shownBall=view.last;ball.animate?.([{transform:'translateY(14px) scale(.7)',opacity:.4},{transform:'translateY(0) scale(1)',opacity:1}],{duration:500,easing:'ease-out'}); }
    $('bingo-ticket-last').textContent = 'Último número: ' + (view.last ?? '—');
    $('bingo-called').replaceChildren(...Array.from({length:5},(_,column)=>{
      const group=node('div',undefined,'bingo-number-column');group.append(node('strong',letters[column]));
      for(let i=1;i<=15;i++){
        const value=column*15+i,number=node('span',String(value));
        number.classList.toggle('winner-number',Boolean(view.winner?.card.includes(value)));
        number.classList.toggle('called',view.called.includes(value));number.classList.toggle('latest',value===view.last);
        number.setAttribute('aria-label',label(value)+(view.called.includes(value)?', salió':', no ha salido'));
        group.append(number);
      }
      return group;
    }));
    $('bingo-own-card').hidden = !view.card;
    $('bingo-card-wait').hidden = Boolean(view.card);
    $('bingo-card-wait').textContent = view.phase==='waiting' ? 'Recibirás un cartón cuando el anfitrión comience la ronda.' : view.phase==='finished' ? 'Esta ronda ya terminó.' : 'Preparando tu cartón…';
    if (view.joinedMidRound && view.card && view.phase==='playing') {
      const target=classic ? view.targetPattern ?? [] : view.pattern;
      const pending=target.filter(cell=>cell!==12 && !view.marks.includes(cell)).length;
      $('bingo-required-legend').textContent='Te uniste a esta ronda · '+pending+' pendientes '+(classic?'de tu línea más cercana':'de la figura')+', en amarillo.';
    }
    if (view.card) $('bingo-card').replaceChildren(...view.card.map((value,cell)=>{
      const button=node('button',cell===12?'★':String(value),'bingo-cell');
      button.type='button';
      button.disabled=cell===12 || view.phase!=='playing' || !view.called.includes(value);
      const required = cell!==12 && (classic ? view.targetPattern ?? [] : view.pattern).includes(cell);
      const pending=view.joinedMidRound && view.phase==='playing' && required && !view.marks.includes(cell);
      button.classList.toggle('late-pending',pending);
      button.classList.toggle('required',required);
      button.classList.toggle('marked',view.marks.includes(cell));
      button.classList.toggle('available',view.called.includes(value));
      button.setAttribute('aria-label',cell===12?'Centro libre':label(value)+(required?', necesaria para bingo':'')+(pending ? view.called.includes(value)?', pendiente: ya salió y puedes marcarla':', pendiente: todavía no ha salido':''));
      button.setAttribute('aria-pressed',String(view.marks.includes(cell)));
      button.onclick=()=>action('bingo-mark',{cell});
      return button;
    }));
    $('bingo-claim').hidden=!view.canClaim;
    renderWinner();
    if (changedRound && view.phase==='waiting') $('bingo').scrollIntoView({block:'start'});
  }
  $('bingo-rule-mode').onchange=()=>{action('bingo-mode',{mode:$('bingo-rule-mode').value});$('bingo-start').disabled=true;};
  $('bingo-save-pattern').onclick=()=>action('bingo-pattern',{pattern:draft});
  $('bingo-start').onclick=()=>action('bingo-start');
  $('bingo-draw').onclick=()=>action('bingo-draw');
  $('bingo-claim').onclick=()=>action('bingo-claim');
  $('bingo-reset').onclick=()=>action('bingo-next');
  $('bingo-save-settings').onclick=()=>{
    if (!$('bingo-rounds').value || !$('bingo-rounds').reportValidity()) return;
    for (const {row,select,amount,custom} of prizeRows) {
      if (!row.hidden && select.value === ':custom') {
        custom.setCustomValidity(custom.value.trim() ? '' : 'Escribe el premio que entregarás.');
        if (!custom.reportValidity()) return;
      }
      if (!row.hidden && !select.value && !amount.reportValidity()) return;
    }
    action('bingo-settings',{totalRounds:Number($('bingo-rounds').value),prizes:chosenPrizes()});
  };
  $('bingo-match-settings').oninput=event=>{
    if(event.target === $('bingo-rounds')) resizePrizes();
    if (!view) return;
    $('bingo-settings-status').textContent = settingsChanged() ? 'Guarda la configuración antes de empezar.' : 'Configuración guardada: premio por ronda.';
    drawEditor();
  };
  $('bingo-preset').onchange=event=>{
    const presets={line:[0,1,2,3,4],column:[0,5,10,15,20],x:[0,4,6,8,12,16,18,20,24],corners:[0,4,20,24],full:Array.from({length:25},(_,i)=>i)};
    if (/^[01]{25}$/.test(event.target.value)) {
      draft=Array.from(event.target.value,(bit,i)=>bit==='1'?i:-1).filter(i=>i>=0);
      drawEditor();
    } else if(presets[event.target.value]){draft=[...presets[event.target.value]];drawEditor();}
  };
  return { render, members };
})();
