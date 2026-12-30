import assert from 'node:assert/strict';
import aquariumConflict from './aquarium-conflict.cjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const url=process.env.QA_URL ?? 'http://localhost:5173/';
const out=resolve(process.env.QA_OUT ?? '/tmp/after-hours-qa');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({
  channel:process.env.CHROME_CHANNEL || undefined,
  executablePath:process.env.CHROME_BIN || undefined,
  args:['--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']
});
const errors=[];
const ready=page=>page.waitForSelector('#stage[data-ready=true][data-restored=true]');
const by=(page,action)=>page.locator(`[data-action="${action}"]`).first();
const tool=(page,action)=>page.locator(`[data-studio="${action}"]`);
const screenshot=(page,name)=>page.screenshot({path:resolve(out,name+'.jpg'),quality:83});
const png=(page,name)=>page.screenshot({path:resolve(out,name+'.png')});
const checkErrors=(page)=>{
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.url().startsWith(url)&&r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function start(viewport,extra={}){
  const ctx=await browser.newContext({viewport,acceptDownloads:true,...extra});
  const page=await ctx.newPage();checkErrors(page);await page.goto(url);await ready(page);
  return {ctx,page};
}
async function grab(page,trigger,name,size){
  const [file]=await Promise.all([page.waitForEvent('download'),trigger.click()]);
  await file.saveAs(resolve(out,name));
  const b=await readFile(resolve(out,name));
  if(size){assert.equal(b.readUInt32BE(16),size[0]);assert.equal(b.readUInt32BE(20),size[1]);}
  return b;
}
async function mouseStroke(page,coords){
  const r=await page.locator('#ink').boundingBox();
  const [first,...rest]=coords;
  await page.mouse.move(r.x+first[0]*r.width,r.y+first[1]*r.height);
  await page.mouse.down();
  for(const [x,y] of rest)await page.mouse.move(r.x+x*r.width,r.y+y*r.height,{steps:5});
  await page.mouse.up();
}
async function touchStroke(ctx,page){
  const cdp=await ctx.newCDPSession(page),r=await page.locator('#ink').boundingBox();
  const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:Math.round(r.x+r.width*x),y:Math.round(r.y+r.height*y),id:0}]});
  await send('touchStart',.18,.54);
  for(const [x,y] of [[.28,.37],[.49,.33],[.66,.47],[.79,.32],[.77,.62],[.65,.53],[.48,.67],[.29,.62],[.18,.54]])await send('touchMove',x,y);
  await send('touchEnd',0,0);
}
const alpha=page=>page.locator('#ink').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.reduce((sum,v,i)=>sum+(i%4===3&&v>30?1:0),0));
const phase=async(page,key)=>{
  await page.locator('#time').selectOption(key);
  await page.waitForFunction(k=>document.querySelector('#stage').dataset.phase===k,key);
};

async function checkStorageRecovery(viewport,fish,fault){
  const touch=viewport.width<500;
  const ctx=await browser.newContext({viewport,hasTouch:touch,reducedMotion:'reduce'});
  const page=await ctx.newPage();checkErrors(page);
  const click=locator=>touch?locator.tap():locator.click();
  const setup=new URL('?storage-fixture',url).href;
  const stored={version:1,savedAt:1,fish:[{...fish,name:'Stored Amberwake'}],
    settings:{lang:'en',time:'day',hour:12,quality:'low',social:true,speed:1},
    experiments:[{experiment:'remember',seed:42,elapsed:20,runs:[]}]};
  try{
    await page.route(setup,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Storage fixture</title>'}));
    await page.goto(setup);
    await page.evaluate(save=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('after-hours-aquarium',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('records');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('records','readwrite');
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>{db.close();reject(tx.error);};
        tx.objectStore('records').put(save,'pond');
      };
    }),stored);
    await page.addInitScript(fault=>{
      const open=IDBFactory.prototype.open,transaction=IDBDatabase.prototype.transaction;
      const state={available:false,writes:0};
      window.recoveryTest=state;
      IDBFactory.prototype.open=function(name,...args){
        if(name==='after-hours-aquarium'&&!state.available&&fault==='open')throw new DOMException('Fixture unavailable','SecurityError');
        return open.call(this,name,...args);
      };
      IDBDatabase.prototype.transaction=function(stores,mode,...args){
        const tx=transaction.call(this,stores,mode,...args);
        if(this.name==='after-hours-aquarium'){
          if(mode==='readwrite')state.writes++;
          if(mode==='readonly'&&!state.available&&fault==='read')queueMicrotask(()=>tx.abort());
        }
        return tx;
      };
      state.read=()=>new Promise((resolve,reject)=>{
        const request=open.call(indexedDB,'after-hours-aquarium',1);
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const db=request.result,tx=transaction.call(db,'records','readonly');
          const read=tx.objectStore('records').get('pond');
          tx.oncomplete=()=>{db.close();resolve(read.result);};
          tx.onabort=()=>{db.close();reject(tx.error);};
        };
      });
    },fault);
    await page.goto(url);await ready(page);
    const warning=page.locator('#storage-message');
    await warning.filter({hasText:fault==='open'?'Browser storage is unavailable':'could not be read'}).waitFor();
    const controls=await page.locator('#controls').boundingBox();
    const status=await page.locator('#storage-feedback').boundingBox();
    assert.ok(controls&&status&&controls.y+controls.height<=status.y);
    assert.ok(await page.locator('#storage-feedback').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await click(by(page,'collection'));
    assert.equal(await page.locator('.collection-list article').count(),0);
    await click(by(page,'close'));
    if(touch)await phase(page,'gold');

    await page.evaluate(()=>{
      window.recoveryTest.available=true;
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    assert.deepEqual(await page.evaluate(()=>window.recoveryTest.read()),stored);
    assert.equal(await page.evaluate(()=>window.recoveryTest.writes),0);
    await click(page.locator('#storage-retry'));
    if(touch){
      await warning.filter({hasText:'A saved aquarium is available'}).waitFor();
      assert.equal(await page.locator('#time').inputValue(),'gold');
      assert.deepEqual(await page.evaluate(()=>window.recoveryTest.read()),stored);
      await click(page.getByRole('button',{name:'Restore saved aquarium'}));
    }

    await page.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='13');
    assert.equal(await page.locator('#time').inputValue(),'day');
    await click(by(page,'collection'));
    assert.deepEqual(await page.locator('.collection-list article h3').allTextContents(),['Stored Amberwake']);
    await click(by(page,'close'));
    await phase(page,'midnight');
    await page.waitForFunction(async()=> (await window.recoveryTest.read())?.settings.time==='midnight');
    const updated=await page.evaluate(()=>window.recoveryTest.read());
    assert.deepEqual(updated.fish.map(f=>f.id),[fish.id]);
    assert.deepEqual(updated.experiments,stored.experiments);
  }finally{await ctx.close();}
}

try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}])
    await aquariumConflict(browser,url,viewport);
  const {ctx,page}=await start({width:1440,height:900});
  assert.equal(await page.locator('advent-badge').getAttribute('name'),'Living fishtank');
  await page.locator('advent-badge').getByRole('button',{name:'Share'}).click();
  assert.ok(await page.locator('advent-badge').getByText(/Copy link/i).isVisible());
  await page.locator('advent-badge').getByRole('button',{name:'Share'}).click();
  for(const x of ['blue','morning','day','gold','midnight']){
    await phase(page,x);if(['blue','day','midnight'].includes(x))await screenshot(page,x);
  }
  await phase(page,'blue');
  const tick=Number(await page.locator('#stage').getAttribute('data-tick'));
  await page.waitForFunction(t=>Number(document.querySelector('#stage').dataset.tick)>t+15,tick);
  await by(page,'draw').click();
  await tool(page,'release').click();
  assert.match(await page.locator('.studio-status').textContent(),/Draw or import/);
  const closed=[[.21,.49],[.24,.39],[.36,.32],[.53,.34],[.65,.46],[.80,.30],[.76,.51],[.81,.68],[.65,.55],[.54,.66],[.37,.68],[.23,.59],[.21,.49]];
  await mouseStroke(page,closed);
  const line=await alpha(page);assert.ok(line>1000);
  await tool(page,'undo').click();assert.equal(await alpha(page),0);
  await tool(page,'redo').click();assert.equal(await alpha(page),line);
  await page.locator('[data-colour="#d59451"]').click();await page.locator('[data-tool=fill]').click();
  await mouseStroke(page,[[.42,.51]]);const filled=await alpha(page);assert.ok(filled>line*2);
  await page.locator('[data-tool=pen]').click();await page.locator('[data-colour="#233e41"]').click();
  await mouseStroke(page,[[.28,.46],[.29,.46],[.28,.47],[.29,.47]]);
  await mouseStroke(page,[[.33,.40],[.38,.49],[.34,.59]]);
  await page.locator('[data-tool=eraser]').click();await mouseStroke(page,[[.43,.54],[.47,.56]]);
  assert.ok(await alpha(page)<filled+400);
  await tool(page,'undo').click();
  await page.locator('[data-tool=landmarks]').click();await page.locator('#landmark').selectOption('centre');await mouseStroke(page,[[.45,.49]]);
  await tool(page,'flip').click();await tool(page,'flip').click();
  await page.locator('[data-tool=landmarks]').click();
  await page.locator('#fish-name').fill('Amberwake');await page.locator('#personality').selectOption('curious');
  await screenshot(page,'studio-drawing');
  await tool(page,'release').click();await page.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='13');
  assert.match(await page.locator('#panel h2').textContent(),/Amberwake/);
  await page.waitForFunction(()=>Number(document.querySelector('#stage').dataset.tick)>60);
  await sleep(900);await screenshot(page,'drawing-swimming');
  const movie=await page.evaluate(async()=>{
    const stream=document.querySelector('#pond').captureStream(30);
    const encoder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1_400_000});
    const pieces=[];encoder.ondataavailable=e=>pieces.push(e.data);
    const finished=new Promise(ok=>encoder.onstop=ok);
    encoder.start();await new Promise(r=>setTimeout(r,4200));encoder.stop();await finished;
    stream.getTracks().forEach(t=>t.stop());
    const blob=new Blob(pieces,{type:'video/webm'});
    return new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(blob);});
  });
  assert.ok(movie.length>10_000);await writeFile(resolve(out,'swimming.webm'),Buffer.from(movie,'base64'));
  await by(page,'close-panel').click();
  await by(page,'feed').click();await page.locator('#wet-target').focus();await page.keyboard.press('Enter');
  assert.match(await page.locator('#toast').textContent(),/offering/);
  await by(page,'residents').click();assert.equal(await page.locator('.resident-list article').count(),7);
  await by(page,'follow:resident-0').click();assert.match(await page.locator('#panel h2').textContent(),/bullhead/i);
  await by(page,'close-panel').click();await by(page,'collection').click();
  const config=await grab(page,page.locator('[data-action^="json:"]').first(),'amberwake.fish.json');
  assert.equal(JSON.parse(config).fish.name,'Amberwake');
  const drawing=await grab(page,page.locator('[data-action^="png:"]').first(),'drawing.png',[640,360]);
  await grab(page,page.locator('[data-action^="portrait:"]').first(),'portrait.png',[1500,1000]);
  await page.locator('[data-action^="edit:"]').first().click();await page.locator('#fish-name').fill('Amberwake II');
  await page.waitForFunction(()=>document.querySelector('#ink').getContext('2d').getImageData(260,175,1,1).data[3]>0);
  await tool(page,'release').click();assert.equal(await page.locator('#panel h2').textContent(),'Amberwake II');
  await by(page,'close-panel').click();
  await by(page,'draw').click();
  for(const name of ['bullhead','carp','shoal','imaginary']){
    await page.locator('#outline').selectOption(name);assert.ok(await alpha(page)>4000);
  }
  await tool(page,'clear').click();assert.equal(await alpha(page),0);
  await page.locator('#ink').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Space');
  assert.ok(await alpha(page)>20);
  await page.locator('#image-file').setInputFiles({name:'drawing.png',mimeType:'image/png',buffer:drawing});
  await page.waitForFunction(()=>document.querySelector('#ink').getContext('2d').getImageData(270,175,1,1).data[3]>15);
  await by(page,'close').click();
  await by(page,'postcard').click();await page.locator('#caption').fill('The water remembers.');
  await grab(page,by(page,'download'),'personal-postcard.png',[2400,1500]);
  await by(page,'close').click();
  await by(page,'fullscreen').click();assert.ok(await page.evaluate(()=>!!document.fullscreenElement||document.body.classList.contains('immersive')));
  await page.evaluate(async()=>{if(document.fullscreenElement)await document.exitFullscreen();});
  if(await page.locator('#restore').isVisible())await page.locator('#restore').click();
  await by(page,'hide').click();assert.equal(await page.locator('#controls').isVisible(),false);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#controls').isVisible(),true);
  await by(page,'lab').click();
  await page.locator('#lab-speed').selectOption('4');
  await page.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='4');
  await page.waitForFunction(()=>Number(document.querySelector('#stage').dataset.tick)>800);
  await screenshot(page,'behaviour-lab');
  await by(page,'lab-toggle').click();assert.match(await page.locator('#lab-clock').textContent(),/Paused/);
  await by(page,'lab-reset').click();assert.match(await page.locator('#lab-clock').textContent(),/0 \/ 65/);
  await by(page,'lab-replay').click();assert.match(await page.locator('#lab-clock').textContent(),/Running/);
  for(const [id,count] of [['relocate',1],['crowd',2],['personalities',3]]){
    await page.locator('#experiment').selectOption(id);
    assert.equal(await page.locator('#lab-metrics tbody tr').count(),count);
    if(count>1)await page.locator('#run-focus').selectOption(String(count-1));
  }
  await grab(page,by(page,'csv'),'behaviour.csv');
  await by(page,'close-panel').click();
  await by(page,'lang:pl').click();assert.equal(await page.locator('html').getAttribute('lang'),'pl');
  await sleep(850);
  await page.reload();await ready(page);
  await page.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='13');
  assert.equal(await page.locator('html').getAttribute('lang'),'pl');
  await by(page,'collection').click();assert.match(await page.locator('.collection-list').textContent(),/Amberwake II/);
  for(let i=0;i<7;i++){
    await page.locator('#fish-file').setInputFiles({name:`sample-${i}.fish.json`,mimeType:'application/json',buffer:config});
    await page.waitForFunction(n=>document.querySelectorAll('.collection-list article').length===n,i+2);
  }
  await by(page,'close').click();await page.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='20');
  const fps=await page.evaluate(async()=>{
    const s=document.querySelector('#stage'),f=Number(s.dataset.frames),elapsed=performance.now();
    await new Promise(r=>setTimeout(r,5500));
    return {fps:(Number(s.dataset.frames)-f)*1000/(performance.now()-elapsed),fish:Number(s.dataset.fish),ua:navigator.userAgent,dpr:devicePixelRatio};
  });
  console.log('20-fish frame throughput',JSON.stringify(fps));
  await writeFile(resolve(out,'performance.json'),JSON.stringify(fps,null,2));
  await by(page,'collection').click();page.once('dialog',d=>d.accept());await by(page,'reset-aquarium').click();
  assert.equal(await page.locator('.collection-list article').count(),0);
  await ctx.close();
  const storedFish=JSON.parse(config).fish;
  await checkStorageRecovery({width:1440,height:900},storedFish,'open');
  await checkStorageRecovery({width:390,height:844},storedFish,'read');
  for(const [width,height] of [[1280,800],[768,1024],[390,844],[375,667],[1200,630]]){
    const touch=width<500;
    const {ctx:smallCtx,page:small}=await start({width,height},{hasTouch:touch,reducedMotion:width===375?'reduce':'no-preference'});
    assert.equal(await small.locator('#stage').evaluate(x=>x.scrollWidth),width);
    assert.equal(await small.locator('[data-action=draw]').isVisible(),true);
    if(width===1200){
      await phase(small,'blue');
      const artworkOnly=await small.addStyleTag({content:'#controls, advent-badge, .language, .hero-button {visibility:hidden}'});
      await png(small,'social-preview');
      await artworkOnly.evaluate(node=>node.remove());
    }
    if(width===390)await screenshot(small,'mobile');
    if(width===768)await screenshot(small,'tablet');
    await by(small,'draw').click();
    assert.equal(await small.locator('#dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1),true);
    if(touch){
      await touchStroke(smallCtx,small);
      assert.ok(await alpha(small)>150,'touch drawing produces ink');
      await small.locator('[data-colour="#d59451"]').click();
      await small.locator('[data-tool=fill]').click();
      await small.locator('#ink').click({position:{x:120,y:85}});
      await small.locator('#fish-name').fill('Kropla');
      if(width===390){
        await tool(small,'release').scrollIntoViewIfNeeded();
        await screenshot(small,'mobile-studio');
      }
      await tool(small,'release').click();await small.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='13');
      await sleep(930);
      await screenshot(small,width===390?'mobile-fish':'mobile-small');
      if(width===390){
        await by(small,'close-panel').click();await by(small,'lab').click();
        await small.locator('#lab-speed').selectOption('4');
        await small.waitForFunction(()=>document.querySelector('#stage').dataset.fish==='4');
        await small.waitForFunction(()=>Number(document.querySelector('#stage').dataset.tick)>400);
        await screenshot(small,'mobile-lab');
      }
    }
    await smallCtx.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Chromium passed at 1440×900, 1280×800, 768×1024, 390×844, 375×667 and 1200×630');
  console.log('Mouse, keyboard and CDP touch drawing, outline presets, image import, fill, eraser, landmarks, edit/release, lighting, feeding, all lab modes, fullscreen, EN/PL, restored artwork, PNG/JSON/CSV and badge share');
  console.log('Desktop and mobile IndexedDB failures preserve the stored aquarium and recover without a reload.');
}finally{await browser.close();}
