"""Optional headless geometry regression: BINGO_TEST_URL=http://127.0.0.1:3007 python tests/bingo-centering-browser.py."""
import asyncio,json,os
from pathlib import Path
from playwright.async_api import async_playwright
BASE=os.environ.get('BINGO_TEST_URL','http://127.0.0.1:3007')
ARTIFACTS=Path(os.environ['BINGO_SCREENSHOT_DIR']) if os.environ.get('BINGO_SCREENSHOT_DIR') else None
if ARTIFACTS: ARTIFACTS.mkdir(parents=True,exist_ok=True)
manifest=json.loads((Path(__file__).resolve().parents[1]/'public/atelier/bingo/sprites.json').read_text())

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
  try:
   for width in [1366,390,320]:
    page=await browser.new_page(viewport={'width':width,'height':900},reduced_motion='reduce')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    await page.goto(BASE+'/juegos?modo=bingo')
    await page.wait_for_function("typeof bingoGame!=='undefined'")
    await page.evaluate('''()=>{self='host';state={bingo:true,host:'host',title:'Centrado',members:[{id:'host',name:'Host'},{id:'guest',name:'Guest'}]};document.getElementById('lobby').hidden=true;document.getElementById('bingo').hidden=false;window.testView={mode:'classic',round:'centering',phase:'playing',pattern:[0,1,2,3,4],targetPattern:[],roundIndex:1,totalRounds:2,prize:1000,host:true,called:[],last:null,drawing:false,remaining:75,card:null,marks:[],canClaim:false,winner:null,nearby:[]};window.showNumber=(number,drawing=false)=>bingoGame.render({...window.testView,last:number,called:number?[number]:[],drawing});showNumber(null);}''')
    # Rejoining must not paint uncalled target cells yellow.
    await page.evaluate('''()=>bingoGame.render({...testView,mode:'pattern',joinedMidRound:true,
      card:Array.from({length:25},(_,i)=>Math.floor(i/5)+1+i%5*15),called:[16],last:16,marks:[12]})''')
    assert await page.locator('#bingo-card .available').all_text_contents()==['16']
    assert await page.locator('#bingo-card .late-pending').count()==0
    assert await page.locator('#bingo-card .required:disabled').count()==4
    await page.evaluate('()=>showNumber(null)')
    await page.evaluate('''async()=>{await document.fonts.ready;await Promise.all(['/atelier/bingo/balls-sprites.png','/atelier/bingo/props-sprites.png','/atelier/bingo/cami-sprites.png'].map(src=>new Promise((ok,no)=>{const im=new Image();im.onload=ok;im.onerror=no;im.src=src;})));}''')
    await page.evaluate('''()=>bingoGame.render({...testView,round:"setup",phase:"waiting",mode:"pattern",items:[{id:"service",name:"Canal de texto privado",voucher:true,special:true},{id:"atelier-001",name:"Peluche de prueba"}]})''')
    assert await page.locator('#bingo-members img').count()==2
    assert await page.locator('#bingo-phase').is_visible()
    await page.fill('#bingo-rounds','3')
    await page.select_option('#bingo-prize-item',':custom')
    await page.fill('#bingo-prizes input[type=text]:visible','Nitro')
    await page.select_option('#bingo-prize-item-2','service')
    await page.fill('#bingo-prize-3','7500')
    await page.fill('#bingo-rounds','1')
    await page.fill('#bingo-rounds','3')
    assert await page.input_value('#bingo-prize-item-2')=='service'
    assert await page.input_value('#bingo-prize-3')=='7500'
    await page.select_option('#bingo-preset',label='Corazón')
    assert await page.locator('#bingo-save-pattern').is_enabled()
    await page.select_option('#bingo-prize-item','atelier-001')
    assert await page.locator('#bingo-amount').is_hidden()
    assert await page.locator('#bingo-start').is_disabled()
    assert not await page.evaluate('document.documentElement.scrollWidth>innerWidth')
    await page.evaluate('''()=>{testView.card=Array.from({length:25},(_,i)=>i+1);showNumber(56);}''')
    assert await page.locator('#bingo-ticket-last').text_content()=='Último número: 56'
    assert await page.locator('#bingo-ticket-last').evaluate('el=>el.getClientRects().length===1')
    if ARTIFACTS: await page.locator('.bingo-ticket-top').screenshot(path=str(ARTIFACTS/f'ticket-{width}.png'))
    assert await page.locator('#bingo-phase').is_hidden()
    assert await page.locator('#bingo-phase').text_content()==''
    height={1366:768,390:844,320:640}[width]
    await page.set_viewport_size({'width':width,'height':height})
    await page.evaluate('''()=>bingoGame.render({...testView,mode:'pattern',last:19,called:[19],canClaim:true})''')
    for selector in ['#bingo-called','#bingo-theatre','#bingo-card','#bingo-claim']:
     box=await page.locator(selector).bounding_box()
     assert box and box['y']>=0 and box['y']+box['height']<=height,(width,selector,box)
    await page.set_viewport_size({'width':width,'height':900})
    for number in range(1,76):
     await page.evaluate('n=>showNumber(n)',number)
     delta=await page.evaluate('''sheet=>{const ball=document.getElementById('bingo-ball'),label=document.getElementById('bingo-ball-label');const r=ball.getBoundingClientRect(),t=label.getBoundingClientRect(),m=document.querySelector('.bingo-draw-machine').getBoundingClientRect();const style=getComputedStyle(ball,'::before'),size=style.backgroundSize.split(' ').map(parseFloat),pos=style.backgroundPosition.split(' ').map(parseFloat),sprite=sheet.sprites.find(s=>s.letter===ball.dataset.column);const w=r.width*size[0]/100,h=r.height*size[1]/100;return {anchorX:r.x+r.width/2-(m.x+m.width*.45),anchorY:r.y+r.height/2-(m.y+m.height*165/420),labelX:t.x+t.width/2-r.x-r.width/2,labelY:t.y+t.height/2-r.y-r.height/2,whiteX:(r.width-w)*pos[0]/100+sprite.whiteCenter[0]*w/sheet.width-r.width/2,whiteY:(r.height-h)*pos[1]/100+sprite.whiteCenter[1]*h/sheet.height-r.height/2,text:label.textContent};}''',manifest['balls'])
     assert all(abs(delta[k])<.15 for k in ['anchorX','anchorY','labelX','labelY','whiteX','whiteY']),(width,number,delta)
     assert delta['text'].endswith(str(number)),delta
    # Verify Cami's label against the measured white disc, independently of the ball label.
    cami=await page.evaluate('''()=>{const c=document.querySelector('#bingo-theatre>.bingo-cami').getBoundingClientRect(),n=document.querySelector('.bingo-cami-number').getBoundingClientRect();return [n.x+n.width/2-c.x-c.width*.29916827,n.y+n.height/2-c.y-c.height*.54954928];}''')
    assert all(abs(x)<.15 for x in cami),(width,cami)
    await page.emulate_media(reduced_motion='no-preference')
    await page.evaluate('()=>showNumber(32,true)')
    assert await page.locator('#bingo-ball').evaluate('e=>getComputedStyle(e).opacity')=='0'
    assert await page.locator('.bingo-cami-number').text_content()==''
    assert await page.locator('#bingo-ball-label').text_content()=='…'
    for angle in [0,90,180,270]:
     result=await page.evaluate('''angle=>{const viewport=document.querySelector('.bingo-drum-viewport'),drum=viewport.querySelector('.bingo-machine-drum');drum.getAnimations().forEach(a=>{a.pause();a.currentTime=angle/360*1200;});const center=e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];};const hub=center(viewport),rotor=center(drum),machine=document.querySelector('.bingo-draw-machine').getBoundingClientRect();const radius=parseFloat(getComputedStyle(document.querySelector('.bingo-draw-machine')).getPropertyValue('--orbit-radius'));const distances=[...viewport.querySelectorAll('.bingo-tumble-ball')].map(e=>{e.getAnimations().forEach(a=>{a.pause();a.currentTime=angle/360*800;});const p=center(e);return Math.hypot(p[0]-hub[0],p[1]-hub[1]);});return {hubX:hub[0]-machine.x-machine.width*.45,hubY:hub[1]-machine.y-machine.height*165/420,rotorX:rotor[0]-hub[0],rotorY:rotor[1]-hub[1],radius,distances};}''',angle)
     assert all(abs(result[k])<.15 for k in ['hubX','hubY','rotorX','rotorY']),(width,angle,result)
     assert all(abs(d-result['radius'])<.2 for d in result['distances']),(width,angle,result)
    if ARTIFACTS: await page.locator('#bingo-stage').screenshot(path=str(ARTIFACTS/f'spinning-{width}.png'))
    for frame in [0,1]:
     offset=await page.evaluate('''frame=>{
      const cami=document.querySelector('#bingo-theatre>.bingo-cami'),lever=document.querySelector('.bingo-lever');
      for(const el of [cami,lever]) for(const anim of el.getAnimations()){anim.pause();anim.currentTime=frame*300;}
      const grip=lever.querySelector('rect').getBoundingClientRect(),pose=cami.getBoundingClientRect();
      // Fist centers measured on the two drawing sprites.
      return [grip.x+grip.width/2-pose.x-pose.width*(frame?.82:.815),
              grip.y+grip.height/2-pose.y-pose.height*(frame?.765:.588)];
     }''',frame)
     assert max(map(abs,offset))<5,(width,frame,offset)
    # Optionally capture representative colors for visual review.
    for number in [12,27,32,57,72]:
     await page.emulate_media(reduced_motion='reduce');await page.evaluate('n=>showNumber(n)',number)
     if ARTIFACTS: await page.locator('#bingo-stage').screenshot(path=str(ARTIFACTS/f'centered-{width}-{number}.png'))
    await page.evaluate('''()=>{
     window.finished={...testView,phase:'finished',winner:{name:'Fibi',id:'host',pattern:testView.pattern,card:testView.card,marks:testView.pattern},reward:{payouts:{host:1000}},last:56};
     bingoGame.render(finished);
    }''')
    ribbon=await page.locator('#bingo-result .bingo-art-victory').bounding_box()
    avatar=await page.locator('#bingo-winner-identity img').bounding_box()
    assert ribbon['y']+ribbon['height']<=avatar['y']
    assert abs(ribbon['x']+ribbon['width']/2-avatar['x']-avatar['width']/2)<2
    assert await page.locator('#bingo-award-art').is_visible()
    await page.evaluate('''()=>bingoGame.render({...finished,prizeItem:{id:'atelier-001',name:'Peluche'},prize:0})''')
    assert await page.locator('#bingo-award-art').is_visible()
    await page.evaluate('''()=>bingoGame.render({...finished,prizeItem:{id:'atelier-099',name:'Emoji'},prize:0})''')
    assert await page.locator('#bingo-award-art img').get_attribute('src')=='/atelier/booster-roles/icono.png'
    await page.evaluate('''()=>bingoGame.render({...finished,prize:0,customPrize:'Nitro'})''')
    assert 'Nitro' in await page.locator('#bingo-prize-status').text_content()
    assert not await page.evaluate('document.documentElement.scrollWidth>innerWidth')
    assert await page.locator('#bingo-summary').is_hidden()
    await page.evaluate('''()=>bingoGame.render({...finished,round:'final',roundIndex:2,now:10000,closesAt:190000,winners:[
     {round:1,name:'NombreMuyLargoParaMoviles',buttons:50000},{round:2,name:'Fibi',item:'Peluche de prueba'}
    ]})''')
    assert await page.locator('#bingo-countdown').text_content()=='Cierre en 3:00'
    assert await page.locator('#bingo-winners li').count()==2
    assert await page.locator('#bingo-winners b').all_text_contents()==['50.000 Botones','Peluche de prueba']
    assert await page.locator('#bingo-summary').is_visible()
    assert not await page.evaluate('document.documentElement.scrollWidth>innerWidth')
    await page.evaluate('''()=>bingoGame.render({...testView,round:'new',roundIndex:2,previous:{name:'Maya',buttons:5000}})''')
    assert await page.locator('#bingo-last-detail').text_content()=='Maya · 5000 Botones'
    assert await page.locator('#bingo-current-icon img').get_attribute('src')=='/atelier/saldo/botones.png'
    assert await page.evaluate('''()=>{
      canCreateBingo=false;roomCode=null;setMode('bingo');
      if(!document.getElementById('enter').disabled)return false;
      const timers=new Map();
      window.setInterval=(fn,delay)=>timers.set(delay,fn);
      window.setTimeout=(fn,delay)=>timers.set(delay,fn);
      window.WebSocket=class {
        static OPEN=1; static CLOSING=2;
        readyState=1;
        send(raw){this.last=JSON.parse(raw);}
        close(){this.readyState=2;}
        receive(msg){this.onmessage({data:JSON.stringify(msg)});}
      };
      selectRoom({canReturn:true,mode:'bingo',code:'existing'});
      const first=socket;
      first.onopen();
      if(first.last.type!=='join'||first.last.code!=='existing')return false;
      first.receive({type:'welcome',code:'existing',mode:'bingo',id:'host',token:'test',chat:[]});
      const now=Date.now();
      Date.now=()=>now+18000;
      timers.get(3000)();
      if($('bingo-connection').hidden||!$('bingo-card').inert)return false;
      timers.get(2000)();
      const retryDelay=[...timers.keys()].find(ms=>ms>=1600 && ms<2100 && ms!==2000);
      timers.get(retryDelay)();
      socket.onopen();
      if(socket===first||socket.last.type!=='resume')return false;
      socket.receive({...testView,type:'bingo-state',sync:'updated'});
      return $('bingo-connection').hidden&&!$('bingo-card').inert;
    }''')
    assert not errors,errors
    print(json.dumps({'width':width,'all_75_labels_centered':True,'all_5_white_discs_centered':True,'fixed_rotor_center':True,'balanced_ball_orbits':True,'cami_label_centered':True,'page_errors':errors}),flush=True)
    await page.close()
  finally:await browser.close()
asyncio.run(main())
