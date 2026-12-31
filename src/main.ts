import './style.css';
import { copy, residentsCopy, urlCompanion, type Copy } from './copy.ts';
import { decodeImage, rig, DRAW_H, DRAW_W } from './drawing.ts';
import { download, fishFile, postcard } from './files.ts';
import { icon, type Icon } from './icons.ts';
import { advanceLab, createLab, csv, experiments, feedLab, runMetrics, type Experiment, type Lab } from './lab.ts';
import { saveSession, type SaveStatus } from './save-session.ts';
import { Scene, type View } from './scene.ts';
import { cleanName, initialSettings, langFrom, offlineSeconds, readPortable, restoreFish, updateCustom, type Custom, type History, type Language, type Save } from './storage.ts';
import { Studio, type Draft } from './studio.ts';
import { HEIGHT, WIDTH, MAX_FISH, STEP, SURFACE, addFood, advance, cellCentre, clamp, createFish, distance, emit, lightHours, makeProfile, phaseFor, phases, residents, traits, world, type Fish, type Point } from './world.ts';

const app=document.querySelector<HTMLElement>('#app')!;
app.innerHTML=`
  <div id="stage">
    <canvas id="pond" aria-hidden="true"></canvas>
    <div class="wash"></div>
    <header id="site-header"></header>
    <section id="hero"></section>
    <nav id="controls"></nav>
    <aside id="panel" hidden></aside>
    <div id="toast" role="status" aria-live="polite"></div>
    <button id="restore" type="button" hidden></button>
    <button id="wet-target" type="button" class="sr"></button>
  </div>
  <aside id="storage-feedback">
    <p id="storage-message" role="status"></p>
    <button id="storage-retry" type="button" hidden></button>
    <button id="storage-restore" type="button" hidden></button>
    <button id="storage-replace" type="button" hidden></button>
  </aside>
  <dialog id="dialog"><div class="dialog-frame"><div id="dialog-heading"></div><div id="dialog-body"></div></div></dialog>`;
const q=<E extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<E>(s)!;
const canvas=q<HTMLCanvasElement>('#pond'), stage=q('#stage'), panel=q('#panel'), dialog=q<HTMLDialogElement>('#dialog'), body=q('#dialog-body');
const scene=new Scene(canvas), reduce=matchMedia('(prefers-reduced-motion: reduce)');
let home=world(residents()), settings={...initialSettings,lang:langFrom(location.search)}, customs:Custom[]=[], history:History[]=[];
let view:View='pond', selected:string|null=null, lab:Lab|null=null, ready=false, running=true, hidden=false;
let feeding=false,labPicking=false, trails=false, heat=false, following=true, reduced=reduce.matches, lowAuto=false;
let lastAction=0, toastTimer=0, frames=0, seq=0, saveWait=0;
let dialogMode:'studio'|'residents'|'collection'|'postcard'|'explore'|null=null, dialogOrigin:HTMLElement|null=null;
let activePanel:'profile'|'lab'|null=null;
let labHeat:number[]|undefined;
let recordedRun:History|undefined;
let discardRun=false;
let storageStatus:SaveStatus={warning:null,unsaved:false,busy:false};
const tr=()=>copy[settings.lang];
const label=(k:string)=>tr()[k as keyof Copy]??k;
const number=(n:number,digits=0)=>n.toLocaleString(settings.lang,{maximumFractionDigits:digits});
const pct=(n:number)=>number(n*100)+'%';
const h=(s:string)=>s.replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]!);
function button(key:keyof Copy,action:string,i?:Icon,variant=''){
  return `<button type="button" data-action="${action}" class="${variant}" title="${tr()[key]}">${i?icon(i):''}<span>${tr()[key]}</span></button>`;
}
const ico=(k:keyof Copy,a:string,i:Icon)=>`<button class="icon" type="button" data-action="${a}" title="${tr()[k]}" aria-label="${tr()[k]}">${icon(i)}</button>`;
const opt=(k:string,v:string)=>`<option value="${k}" ${k===v?'selected':''}>${label(k)}</option>`;
const activeWorld=()=>lab?.runs[lab.focus]?.world??home;
const find=()=>home.fish.find(f=>f.id===selected);
const display=(f:Fish)=>f.species?residentsCopy[f.species].title[settings.lang]:f.name;
function toast(key:keyof Copy){
  if(dialog.open&&['badFish','full','exportError'].includes(key)){
    const alert=body.querySelector<HTMLElement>('.dialog-status')??document.createElement('p');
    alert.className='dialog-status';alert.role='status';alert.textContent=tr()[key];body.prepend(alert);return;
  }
  q('#toast').textContent=tr()[key];q('#toast').classList.add('visible');
  clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>q('#toast').classList.remove('visible'),3500);
}
function snapshot():Save{
  const fish=customs.map(c=>{const current=home.fish.find(f=>f.id===c.id);return current?updateCustom(c,current):c;});
  return {version:1,savedAt:Date.now(),fish,settings:{...settings},experiments:history.slice(-12)};
}
function showStorage(){
  const c=tr(),{warning,unsaved,busy}=storageStatus;
  const deleted=warning==='storageDeleted';
  const conflict=deleted||warning==='storageConflict'||warning==='storageChanged';
  const message=q('#storage-message');
  const text=warning?(busy?c.storageChecking:c[warning])+(!conflict&&unsaved?' '+c.storageUnsaved:''):'';
  if(message.textContent!==text)message.textContent=text;
  q('#storage-feedback').toggleAttribute('data-warning',!!warning);
  const retry=q<HTMLButtonElement>('#storage-retry'),restore=q<HTMLButtonElement>('#storage-restore'),replace=q<HTMLButtonElement>('#storage-replace');
  retry.textContent=warning==='storageWriteFailed'?c.storageRetrySave:c.storageRetry;
  retry.hidden=!warning||conflict;retry.disabled=busy;
  restore.textContent=c.storageRestore;restore.hidden=!conflict||deleted;
  restore.disabled=busy;
  replace.textContent=deleted?c.storageRecreate:c.storageReplace;replace.hidden=!conflict;
  replace.disabled=busy;
}
async function art(record:Custom){
  try{
    const img=await decodeImage(record.image),source=document.createElement('canvas');
    source.width=DRAW_W;source.height=DRAW_H;
    source.getContext('2d',{willReadFrequently:true})!.drawImage(img,0,0,DRAW_W,DRAW_H);
    const texture=rig(source,record.marks);
    if(!texture)return null;
    return {f:restoreFish(record),texture};
  }catch{return null;}
}
function newId(){return 'fish-'+Date.now().toString(36)+'-'+(seq++).toString(36);}
function upsert(d:Draft){
  const old=customs.find(c=>c.id===d.id);
  if(!old&&home.fish.length>=MAX_FISH)return false;
  const id=old?.id??newId(), seed=old?.seed??((20261+home.ticks*113+seq*7919)>>>0);
  const trait=d.trait==='surprise'?traits[seed%traits.length]!:d.trait;
  const name=d.name||(old?.name??(settings.lang==='pl'?'Ryba ':'Fish ')+(customs.length+1));
  const size=clamp(107+d.texture.width/d.texture.height*10,100,163);
  const profile=old?.trait===trait?old.profile:makeProfile(trait,seed,d.texture.width/d.texture.height);
  let f=old?home.fish.find(x=>x.id===id):undefined;
  if(f){Object.assign(f,{name,trait,profile,size});}
  else{
    f=createFish(id,name,trait,seed,{x:clamp(scene.unproject({x:canvas.clientWidth*.55,y:canvas.clientHeight*.49}).x,450,1180),y:490},{profile,size,birth:home.time});
    home.fish.push(f);emit(home,f,'release');
  }
  const record=updateCustom({id,name,trait,profile,seed,image:d.image,marks:d.marks,size,x:f.x,y:f.y,heading:f.heading,distance:0,memory:f.memory,history:[]},f);
  customs=old?customs.map(c=>c.id===id?record:c):[...customs,record];scene.setTexture(id,d.texture);
  if(lab)leaveLab();
  closeDialog();selectFish(f.id);schedule();toast(old?'updated':'released');return true;
}
const studio=new Studio(body,upsert);
void scene.ready.then(()=>{ready=true;stage.dataset.ready='true';});
const {schedule,retry,choose}=saveSession({
  snapshot,
  prepare:r=>Promise.all(r.fish.slice(0,MAX_FISH-home.fish.length+customs.length)
    .map(async record=>({record,prepared:await art(record)}))),
  apply:(r,items)=>{
    const previous=new Set(customs.map(c=>c.id));
    for(const id of previous)scene.setTexture(id,null);
    home.fish=home.fish.filter(f=>!previous.has(f.id));
    customs=[];
    settings={...r.settings,lang:langFrom(location.search,r.settings.lang)};
    history=r.experiments;
    // Keep an active lab visible without saving its discarded entry again.
    if(recordedRun){recordedRun=undefined;discardRun=true;}
    for(const {record,prepared} of items)if(prepared){
      customs.push(record);home.fish.push(prepared.f);scene.setTexture(record.id,prepared.texture);
    }
    if(selected&&!find()){selected=null;if(activePanel==='profile')activePanel=null;}
    const ticks=r.savedAt?Math.floor(offlineSeconds(r.savedAt,Date.now())/STEP):0;
    home.hour=settings.time==='auto'?settings.hour:lightHours[settings.time];home.social=settings.social;
    for(let i=0;i<ticks;i++)advance(home);
    chrome();showPanel();
    if(dialogMode==='collection'||dialogMode==='explore')renderDialog();
  },
  feedback:(status,success)=>{storageStatus=status;showStorage();if(success)toast(success);},
});
q('#storage-retry').onclick=()=>void retry();
q('#storage-restore').onclick=()=>void choose(true);
q('#storage-replace').onclick=()=>void choose(false);
void retry().then(()=>{stage.dataset.restored='true';});

function chrome(){
  const c=tr();document.documentElement.lang=settings.lang;document.title=c.title+': '+c.edition;
  q('#site-header').innerHTML=`<span class="location"><i></i>${c.location}</span>
    <div class="language" aria-label="EN / PL">${(['en','pl'] as const).map(l=>`<button type="button" data-action="lang:${l}" lang="${l}" aria-pressed="${settings.lang===l}">${l.toUpperCase()}</button>`).join('')}</div>`;
  q('#hero').innerHTML=`<p class="eyebrow"><span></span>${c.edition}</p><h1>${c.title}</h1><p class="subtitle">${c.subtitle}</p>
    ${button('draw','draw','draw','primary hero-button')}`;
  q('#controls').setAttribute('aria-label',c.explore);
  q('#controls').innerHTML=`<div class="dock-left">
    ${button('explore','explore','explore')}${button('residents','residents','residents')}${button('lab','lab','lab')}
    ${button('collection','collection')}${button('feed','feed','feed',feeding?'accent':'')}
    </div><div class="dock-right">
      <label class="light-select"><span class="sr">${c.time}</span><select id="time" aria-label="${c.time}">${['auto',...phases].map(k=>opt(k,settings.time)).join('')}</select></label>
      ${ico('exports','postcard','exports')}${ico('hide','hide','hide')}${ico('fullscreen','fullscreen','fullscreen')}
    </div>`;
  const r=q<HTMLButtonElement>('#restore');r.textContent=c.show;r.hidden=!hidden;
  q('#wet-target').textContent=c.feedHint;
  showStorage();
  q('#time').addEventListener('change',e=>setTime((e.target as HTMLSelectElement).value));
  q(`[data-action="feed"]`).setAttribute('aria-pressed',String(feeding));
  stage.dataset.immersive=String(hidden);
  stage.dataset.lab=String(!!lab);
  document.body.classList.toggle('immersive',hidden);
}
function setTime(value:string){
  settings.time=phases.find(x=>x===value)??'auto';lastAction++;
  if(settings.time!=='auto')settings.hour=lightHours[settings.time];
  if(!lab)home.hour=settings.hour;schedule();
}
function showDialog(mode:NonNullable<typeof dialogMode>,trigger?:HTMLElement,existing?:Custom){
  if(!dialog.open){dialogOrigin=trigger??(document.activeElement as HTMLElement);dialog.showModal();}
  dialogMode=mode;dialog.dataset.mode=mode;
  renderDialog();
  if(mode==='studio')void studio.open(tr(),existing);
  q('#dialog-heading button').focus();
}
function closeDialog(){if(dialog.open)dialog.close();dialogMode=null;dialogOrigin?.focus();}
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog();});
function renderDialog(){
  if(!dialogMode)return;
  const c=tr(),titles={studio:c.draw,residents:c.residents,collection:c.collection,postcard:c.exports,explore:c.explore};
  q('#dialog-heading').innerHTML=`<div><p class="label">${c.edition}</p><h2 id="sheet-title">${titles[dialogMode]}</h2></div>${ico('close','close','close')}`;
  dialog.setAttribute('aria-labelledby','sheet-title');
  if(dialogMode==='studio'){studio.render(c);return;}
  if(dialogMode==='residents'){
    body.innerHTML=`<p class="intro">${c.note}</p><div class="resident-list">${Object.entries(residentsCopy).map(([id,v])=>{
      const fish=home.fish.find(f=>f.species===id);
      return `<article><img src="./art/species/${id}.webp" alt="" loading="lazy"><div><p class="label">${v.url?c.doc:c.representative}</p><h3>${v.title[settings.lang]}</h3><em>${v.latin}</em><p>${v.note[settings.lang]}</p><div class="row"><button data-action="follow:${fish?.id}">${c.follow}</button>${v.url?`<a href="${v.url}" target="_blank" rel="noopener">${c.doc} ↗</a>`:''}</div></div></article>`;
    }).join('')}</div><p><a href="${urlCompanion}" target="_blank" rel="noopener">${c.companion} ↗</a></p>`;
  }
  if(dialogMode==='collection'){
    body.innerHTML=`<p class="intro">${c.help}</p>
      <div class="row">${button('draw','draw','draw','primary')}${button('importFish','import-fish')}<input type="file" id="fish-file" accept=".json,application/json" hidden></div>
      <div class="collection-list">${customs.length?customs.map(f=>`<article><img src="${f.image}" alt=""><div><h3>${h(f.name)}</h3><p class="hint">${c[f.trait]}</p>
      <div class="row"><button data-action="follow:${f.id}">${c.follow}</button><button data-action="edit:${f.id}">${c.edit}</button>
      <button data-action="rename:${f.id}">${c.rename}</button><button data-action="remove:${f.id}">${c.remove}</button>
      <button data-action="json:${f.id}">${c.fishJson}</button><button data-action="png:${f.id}">${c.drawingPng}</button><button data-action="portrait:${f.id}">${c.portrait}</button></div></div></article>`).join(''):`<p>${c.empty}</p>`}</div>
      <button data-action="reset-aquarium" class="quiet">${c.resetPond}</button>`;
    q<HTMLInputElement>('#fish-file').onchange=async e=>{
      const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;
      if(home.fish.length>=MAX_FISH){toast('full');return;}
      try{
        const data=file.size<2_700_000?readPortable(await file.text()):null;
        if(!data)throw Error();
        data.id=newId();const loaded=await art(data);if(!loaded)throw Error();
        if(home.fish.length>=MAX_FISH){toast('full');return;}
        customs.push(data);home.fish.push(loaded.f);scene.setTexture(data.id,loaded.texture);
        emit(home,loaded.f,'release');schedule();renderDialog();toast('released');
      }catch{toast('badFish');}
    };
  }
  if(dialogMode==='postcard'){
    body.innerHTML=`<p class="intro">${c.postcardHint}</p><canvas id="postcard-preview" width="640" height="400" aria-label="${c.exports}"></canvas>
      <label class="post-label">${c.caption}<input maxlength="85" id="caption" autocomplete="off"></label>${button('download','download','exports','primary')}`;
    scene.snapshot(q<HTMLCanvasElement>('#postcard-preview'),activeWorld());
  }
  if(dialogMode==='explore'){
    body.innerHTML=`<div class="row view-controls">${(['pond','water','bed'] as const).map(v=>`<button type="button" data-action="view:${v}" aria-pressed="${v===view}">${c[v]}</button>`).join('')}</div>
    <div class="setting-row"><label>${c.quality}<select id="quality">${['auto','low'].map(k=>`<option value="${k}" ${k===settings.quality?'selected':''}>${k==='auto'?(settings.lang==='pl'?'Automatyczne':'Automatic'):c.low}</option>`).join('')}</select></label>
    <label>${c.speed}<select id="speed">${[1,2,4].map(n=>`<option value="${n}" ${n===settings.speed?'selected':''}>${n}×</option>`).join('')}</select></label>
    ${button(running?'pause':'resume','toggle',running?'pause':'resume')}${button('fullscreen','fullscreen','fullscreen')}</div>
    <p class="intro">${c.note}</p><p><a href="${urlCompanion}" target="_blank" rel="noopener">${c.companion} ↗</a></p>`;
    q<HTMLSelectElement>('#quality').onchange=e=>{settings.quality=(e.target as HTMLSelectElement).value==='low'?'low':'auto';schedule();};
    q<HTMLSelectElement>('#speed').onchange=e=>{settings.speed=Number((e.target as HTMLSelectElement).value);schedule();};
  }
}
function selectFish(id:string,follow=true){
  if(!home.fish.some(f=>f.id===id))return;
  selected=id;following=follow;activePanel='profile';closeDialog();showPanel();
}
function rememberRun(){
  if(!lab||discardRun||lab.elapsed<1||recordedRun?.elapsed===lab.elapsed)return;
  const entry={experiment:lab.id,seed:lab.seed,elapsed:lab.elapsed,runs:lab.runs.map(r=>{
    const m=runMetrics(r);return {label:r.label,trials:m.trials,discoveries:m.discoveries,mean:m.mean};
  })};
  const index=recordedRun?history.indexOf(recordedRun):-1;
  if(index<0)history.push(entry);else history[index]=entry;
  recordedRun=entry;history=history.slice(-12);schedule();
}
function startLab(id:Experiment,paused=false){
  rememberRun();selected=null;feeding=false;labPicking=false;
  lab=createLab(id);lab.paused=paused;recordedRun=undefined;discardRun=false;trails=true;heat=true;
  activePanel='lab';view='pond';chrome();showPanel();
}
function leaveLab(){
  rememberRun();lab=null;labPicking=false;activePanel=null;trails=false;heat=false;
  showPanel();chrome();
}
const profileMarkup=()=>{
  const f=find();if(!f)return '';
  const c=tr(),sp=f.species?residentsCopy[f.species]:null;
  return `<p class="label">${sp?c.resident:c.visitor}</p><h2>${h(display(f))}</h2>${sp?`<em>${sp.latin}</em>`:''}
    <dl id="profile-stats"></dl><p class="hint" id="fish-recent"></p>
    <div class="row"><button data-action="follow-switch" aria-pressed="${following}">${following?c.stopFollow:c.follow}</button>
    <button data-action="trails" aria-pressed="${trails}">${c.trails}</button>
    <button data-action="heat" aria-pressed="${heat}">${c.heat}</button>
    ${sp?'':`<button data-action="edit:${f.id}">${c.edit}</button>`}</div>`;
};
function showPanel(){
  const c=tr();stage.dataset.panel=activePanel??'none';
  panel.hidden=!activePanel;
  if(!activePanel)return;
  panel.innerHTML=`${ico('close','close-panel','close')}`+(lab?`
    <p class="label">${c.lab}</p>
    <label class="sr" for="experiment">${c.lab}</label>
    <select id="experiment">${experiments.map(k=>opt(k,lab!.id)).join('')}</select>
    <p class="hint lab-description">${c[(lab.id+'Text') as keyof Copy]}</p>
    ${lab.runs.length>1?`<label class="sr" for="run-focus">${c.feedingArea}</label><select id="run-focus">${lab.runs.map((r,i)=>`<option value="${i}" ${i===lab!.focus?'selected':''}>${label(r.label)}</option>`).join('')}</select>`:''}
    <div class="lab-clock" id="lab-clock"></div>
    <div class="row lab-playback"><button data-action="lab-toggle" id="lab-toggle">${lab.paused?c.resume:c.pause}</button>
    ${button('reset','lab-reset')}${button('replay','lab-replay')}
    <label><span class="sr">${c.speed}</span><select id="lab-speed" aria-label="${c.speed}">${[1,2,4].map(n=>`<option value="${n}" ${n===lab!.rate?'selected':''}>${n}×</option>`).join('')}</select></label></div>
    <div id="lab-metrics"></div><div class="row">${button('feedLab','lab-feed')}${button('pickPlace','lab-pick','explore',labPicking?'accent':'')}
    <button data-action="trails" aria-pressed="${trails}">${c.trails}</button><button data-action="heat" aria-pressed="${heat}">${c.heat}</button></div>
    <p class="hint">${c.discovery}</p><p class="hint">${c.replayHint}</p>
    <div class="row">${button('csv','csv')}</div><details><summary>${c.history}</summary>
    <p class="hint">${history.length?history.slice().reverse().map(x=>label(x.experiment)+' · '+number(x.elapsed)+' '+c.seconds).join('<br>'):c.noRuns}</p></details>
    <p class="fine">${c.labNote}</p>`:profileMarkup());
  if(lab){
    q<HTMLSelectElement>('#experiment').onchange=e=>startLab((e.target as HTMLSelectElement).value as Experiment);
    const focus=q<HTMLSelectElement>('#run-focus');
    if(focus)focus.onchange=e=>{if(lab){lab.focus=Number((e.target as HTMLSelectElement).value);updatePanel();}};
    q<HTMLSelectElement>('#lab-speed').onchange=e=>{if(lab)lab.rate=Number((e.target as HTMLSelectElement).value);};
  }
  updatePanel();
}
function updatePanel(){
  if(panel.hidden)return;
  const c=tr();
  if(lab){
    q('#lab-clock').textContent=`${lab.done?c.done:lab.paused?c.paused:c.running} · ${number(lab.elapsed,1)} / 65 ${c.seconds}`;
    q('#lab-toggle').textContent=lab.paused?c.resume:c.pause;
    const items=lab.runs.map((r,i)=>{
      const m=runMetrics(r);
      if(i===lab!.focus)labHeat=m.heat;
      return `<tr><th scope="row">${label(r.label)}</th><td>${m.discoveries}/${m.trials}</td><td>${m.mean===null?'—':number(m.mean,1)+' '+c.seconds}</td><td>${pct(m.learned)}</td>${lab!.id==='relocate'?'<td>'+pct(m.prior)+'</td>':''}<td>${m.individuals}/${r.world.fish.length}</td></tr>`;
    });
    q('#lab-metrics').innerHTML=`<table><thead><tr><th scope="col"></th><th scope="col" title="${c.found} / ${c.trial}">${c.found}</th><th scope="col">${c.latency}</th><th scope="col">${c.learnedMetric}</th>${lab.id==='relocate'?'<th scope="col">'+c.oldMetric+'</th>':''}<th scope="col">${c.individuals}</th></tr></thead><tbody>${items.join('')}</tbody></table>`;
  }else{
    const f=find();if(!f)return;
    const preference=scene.heat(f,home);const strongest=preference.indexOf(Math.max(...preference));
    const max=preference[strongest]??0;
    const dp=(p:Point)=>number(p.x/WIDTH*100)+'% / '+number((p.y-SURFACE)/(HEIGHT-SURFACE)*100)+'%';
    q('#profile-stats').innerHTML=[
      [c.personality,c[f.trait]??f.trait], [c.area,f.profile.depth>.72?c.bottom:f.profile.depth<.42?c.top:c.middle], [c.distance,number(f.distance)+' '+c.units], [c.memory,max<.01?c.none:pct(max)+' · '+dp(cellCentre(strongest))]
    ].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')+`<div class="activity"><dt class="sr">${c.area}</dt><dd>${c[f.activity]}</dd></div>`;
    q('#fish-recent').textContent=f.history.length?c.recent+' · '+f.history.slice(-3).map(dp).join(' · '):c.noRecent;
  }
}
function setHidden(x:boolean){hidden=x;chrome();if(hidden)q('#restore').focus();}
async function fullscreen(){
  if(document.fullscreenElement){await document.exitFullscreen();return;}
  if(document.documentElement.requestFullscreen)try{await document.documentElement.requestFullscreen();return;}catch{/* immersive fallback */}
  setHidden(!hidden);
}
function changeLanguage(lang:Language){
  if(settings.lang===lang)return;
  settings.lang=lang;
  const url=new URL(location.href);url.searchParams.set('lang',lang);window.history.replaceState(null,'',url);
  chrome();if(dialogMode)renderDialog();showPanel();schedule();
  q(`[data-action="lang:${lang}"]`).focus({preventScroll:true});
}
function waterAction(p:Point){
  if(p.y<SURFACE+20)return;
  if(lab&&labPicking){feedLab(lab,p);labPicking=false;showPanel();return;}
  if(lab)return;
  if(feeding){addFood(home,p);feeding=false;chrome();toast('fed');return;}
  const hit=home.fish.map(f=>({f,d:Math.hypot((f.x-p.x)*.71,(f.y-p.y)*1.3)})).filter(({f,d})=>d<f.size*.52).sort((a,b)=>a.d-b.d)[0];
  if(hit&&!hidden){selectFish(hit.f.id);return;}
  emit(home,p,'touch');
}
canvas.addEventListener('pointerup',e=>{
  const r=canvas.getBoundingClientRect();waterAction(scene.unproject({x:e.clientX-r.left,y:e.clientY-r.top}));
});
q('#wet-target').onclick=()=>waterAction({x:800,y:560});
q('#restore').onclick=()=>setHidden(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open){if(hidden)setHidden(false);else if(activePanel)q<HTMLButtonElement>('[data-action="close-panel"]').click();}});
document.addEventListener('click',async e=>{
  const target=(e.target as HTMLElement).closest<HTMLElement>('[data-action]');if(!target)return;
  const [action,value]=target.dataset.action!.split(':');lastAction++;
  if(action==='draw'){showDialog('studio',target);return;}
  if(action==='lang'&&(value==='en'||value==='pl')){changeLanguage(value);return;}
  if(action==='explore'||action==='residents'||action==='collection'||action==='postcard'){showDialog(action,target);return;}
  if(action==='close'){closeDialog();return;}
  if(action==='fullscreen'){await fullscreen();return;}
  if(action==='hide'){setHidden(true);return;}
  if(action==='view'){view=value as View;following=false;closeDialog();return;}
  if(action==='toggle'){running=!running;renderDialog();return;}
  if(action==='lab'){if(lab)leaveLab();else startLab('remember');return;}
  if(action==='close-panel'){if(lab)leaveLab();else{activePanel=null;selected=null;showPanel();}return;}
  if(action==='feed'){if(lab)leaveLab();feeding=!feeding;chrome();if(feeding)toast('feedHint');return;}
  if(action==='follow'&&value){if(lab)leaveLab();selectFish(value);return;}
  if(action==='follow-switch'){following=!following;showPanel();return;}
  if(action==='trails'){trails=!trails;showPanel();return;}
  if(action==='heat'){heat=!heat;showPanel();return;}
  if(action==='lab-toggle'&&lab){if(lab.done)startLab(lab.id);else{lab.paused=!lab.paused;updatePanel();}return;}
  if((action==='lab-reset'||action==='lab-replay')&&lab){startLab(lab.id,action==='lab-reset');return;}
  if(action==='lab-pick'&&lab){labPicking=!labPicking;showPanel();if(labPicking)toast('feedHint');return;}
  if(action==='lab-feed'&&lab){feedLab(lab);updatePanel();return;}
  if(action==='csv'&&lab){download(new Blob([csv(lab)],{type:'text/csv;charset=utf-8'}),'after-hours-'+lab.id+'.csv');return;}
  if(action==='import-fish'){q<HTMLInputElement>('#fish-file').click();return;}
  if(action==='reset-aquarium'&&confirm(tr().resetQuestion)){
    if(lab)leaveLab();
    for(const f of customs)scene.setTexture(f.id,null);
    customs=[];history=[];settings={...initialSettings,lang:settings.lang};
    home=world(residents());selected=null;activePanel=null;view='pond';showPanel();chrome();renderDialog();schedule();return;
  }
  if(action==='download'){
    try{const c=tr();await postcard(scene,activeWorld(),q<HTMLInputElement>('#caption').value.trim(),c.title,c.edition,c.location);}
    catch{toast('exportError');}return;
  }
  const data=customs.find(f=>f.id===value),f=home.fish.find(f=>f.id===value);if(!data||!f)return;
  if(action==='edit'){showDialog('studio',target,data);return;}
  if(action==='remove'&&confirm(tr().removeQuestion)){
    customs=customs.filter(x=>x.id!==value);home.fish=home.fish.filter(x=>x.id!==value);scene.setTexture(data.id,null);
    if(selected===value){selected=null;activePanel=null;showPanel();}renderDialog();schedule();toast('removed');return;
  }
  if(action==='rename'){
    const name=cleanName(prompt(tr().fishName,data.name));
    if(name){data.name=f.name=name;renderDialog();if(activePanel)showPanel();schedule();}
    return;
  }
  if(action==='json'||action==='png'||action==='portrait')try{await fishFile(action,updateCustom(data,f),f,scene,tr().location);}catch{toast('exportError');}
});
let last=0,renderAt=0,uiAt=0,acc=0,slow=0;
function frame(now:number){
  requestAnimationFrame(frame);
  const dt=last?Math.min(.10,(now-last)/1000):0;last=now;
  if(document.hidden)return;
  const rate=lab?.rate??(reduced?Math.min(settings.speed,1):settings.speed);
  if(lab&&!lab.paused||!lab&&running){
    acc+=dt*rate;
    while(acc>=STEP){
      if(lab)advanceLab(lab);
      else{
        if(settings.time==='auto')settings.hour=(settings.hour+STEP/46)%24;
        home.hour=settings.time==='auto'?settings.hour:lightHours[settings.time];home.social=settings.social;advance(home);
      }
      acc-=STEP;
    }
  }else acc=0;
  if(!lab)home.hour=settings.time==='auto'?settings.hour:lightHours[settings.time];
  if(ready&&now-renderAt>(reduced?76:(settings.quality==='low'||lowAuto?26:14))){
    const w=activeWorld(),f=find();let layer:number[]|undefined;
    if(heat)layer=lab?labHeat:f?scene.heat(f,w):undefined;
    scene.render(w,{view:lab&&canvas.clientWidth<630?'water':view,selected,follow:following,trails,heat:layer,focus:lab?.target,quality:(settings.quality==='low'||lowAuto) ? .64 : 1,frozen:reduced});
    if(dialogMode==='studio')studio.animate(now/1000,reduced);
    renderAt=now;frames++;
  }
  if(dt>.034)slow=Math.min(80,slow+1);else slow=Math.max(0,slow-.5);
  if(slow>=60)lowAuto=true;
  if(now-uiAt>440){
    updatePanel();uiAt=now;stage.dataset.frames=String(frames);stage.dataset.fish=String(activeWorld().fish.length);stage.dataset.tick=String(activeWorld().ticks);
    stage.dataset.phase=phaseFor(activeWorld().hour);
    if(lab?.done)rememberRun();
  }
  if(now-saveWait>10000){saveWait=now;if(customs.length||lastAction)schedule(false);}
}
reduce.addEventListener('change',e=>{reduced=e.matches;});
document.addEventListener('visibilitychange',()=>{last=0;acc=0;if(document.hidden){rememberRun();schedule(false);}});
chrome();requestAnimationFrame(frame);
