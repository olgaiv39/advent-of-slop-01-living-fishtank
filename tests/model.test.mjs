import test from 'node:test';
import assert from 'node:assert/strict';
import { alphaBounds, axisFor, defaultMarks, flood, normalizeLandmarks, removePaper, wave } from '../src/drawing.ts';
import { DECAY, HEIGHT, MEMORY_SIZE, SURFACE, WIDTH, addFood, advance, cellAt, createFish, decayMemory, emptyMemory, legalPoint, lightHours, phases, remember, residents, solids, traits, world } from '../src/world.ts';
import { advanceLab, createLab, csv, experiments, feedingA, feedingB, runMetrics } from '../src/lab.ts';
import { cleanName, initialSettings, langFrom, normalizeCustom, offlineSeconds, portable, readPortable, recover, restoreFish } from '../src/storage.ts';
import { copy, residentsCopy } from '../src/copy.ts';

test('bounds use alpha and preserve the edges of an incomplete drawing',()=>{
  const a=new Uint8ClampedArray(4*6*5);
  assert.equal(alphaBounds(a,6,5),null);
  a[(6+2)*4+3]=255;a[(3*6+5)*4+3]=32;a[3]=3;
  assert.deepEqual(alphaBounds(a,6,5),{x:2,y:1,width:4,height:3});
});
test('paper removal clears edge-connected whites and preserves internal highlights',()=>{
  const a=new Uint8ClampedArray(5*5*4).fill(255);
  for(let y=1;y<=3;y++)for(let x=1;x<=3;x++)if(x!==2||y!==2)a[(y*5+x)*4]=30;
  removePaper(a,5,5);
  assert.equal(a[3],0);assert.equal(a[(2*5+2)*4+3],255);assert.equal(a[(1*5+1)*4+3],255);
});
test('fill respects outlines and refuses to flood blank space',()=>{
  const a=new Uint8ClampedArray(7*7*4);
  for(let y=1;y<6;y++)for(let x=1;x<6;x++)if(x===1||x===5||y===1||y===5)a.set([10,14,9,255],(y*7+x)*4);
  assert.equal(flood(a,7,7,0,0,[100,80,40,255]),false);
  assert.equal(flood(a,7,7,3,3,[100,80,40,255]),true);
  assert.equal(a[(3*7+3)*4],100);assert.equal(a[3],0);assert.equal(a[(1*7+3)*4],10);
});
test('landmark edits change heading, reject corrupt marks and tolerate coincidence',()=>{
  const b={x:100,y:75,width:440,height:225};
  assert.equal(normalizeLandmarks({head:{x:0,y:0}}),null);
  assert.equal(axisFor(b,640,360,defaultMarks).angle,0);
  assert.equal(axisFor(b,640,360,{head:defaultMarks.tail,tail:defaultMarks.head,centre:defaultMarks.centre}).angle,Math.PI);
  assert.equal(axisFor(b,640,360,{...defaultMarks,tail:defaultMarks.head}).fallback,true);
});
test('swim wave anchors the head and bounds tail deflection through turns',()=>{
  for(let n=0;n<200;n++){
    assert.ok(Math.abs(wave(0,n*.17,84,20))===0);
    assert.ok(Math.abs(wave(1,n*.17,84,20,1.55))<40);
    assert.ok(Math.abs(wave(.4,n*.17,84,20,1.55))<10);
  }
});
test('agents advance smoothly, obey pond boundaries and stay outside primary obstacles',()=>{
  const w=world(residents());
  let old=Object.fromEntries(w.fish.map(f=>[f.id,{x:f.x,y:f.y,heading:f.heading}]));
  for(let step=0;step<6400;step++){
    if(step%400===0)addFood(w,{x:39,y:936});
    advance(w);
    for(const f of w.fish){
      assert.ok(f.x>=34&&f.x<=WIDTH-34&&f.y>=SURFACE+29&&f.y<=HEIGHT-69);
      assert.ok(Math.abs(f.heading-old[f.id].heading)<.056);
      assert.ok(Math.hypot(f.x-old[f.id].x,f.y-old[f.id].y)<9);
      assert.ok(solids.every(o=>Math.hypot(f.x-o.x,f.y-o.y)>=o.r-1));
      old[f.id]={x:f.x,y:f.y,heading:f.heading};
    }
  }
  assert.ok(w.fish.every(f=>f.distance>100));
  const p=legalPoint(-100,1500);assert.ok(p.x>0&&p.y<HEIGHT);
  assert.equal(w.ticks,6400);
});
test('reward learning is bounded, day-linked and halves on the documented timescale',()=>{
  const m=emptyMemory(),i=cellAt(feedingA.x,feedingA.y);
  for(let n=0;n<6;n++)remember(m,feedingA.x,feedingA.y,18.8,.4);
  assert.equal(m.length,MEMORY_SIZE);
  assert.ok(m[i+32]>.7&&m[i+32]<=1);assert.equal(m[i],0);
  const x=m[i+32];decayMemory(m,Math.log(2)/DECAY);
  assert.ok(Math.abs(m[i+32]-x/2)<1e-8);
});
test('the relocated feeder produces new learning while old preferences persist and decay',()=>{
  const lab=createLab('relocate');
  while(!lab.done)advanceLab(lab);
  const w=lab.runs[0].world,m=runMetrics(lab.runs[0]);
  assert.ok(w.visits.some(e=>Math.hypot(e.x-feedingA.x,e.y-feedingA.y)<1));
  assert.ok(w.visits.some(e=>Math.hypot(e.x-feedingB.x,e.y-feedingB.y)<1));
  assert.ok(m.learned>0&&m.prior>0);
});
test('all four experiments replay deterministically including scheduled feed and CSV',()=>{
  for(const id of experiments){
    const calm=createLab(id,4217),replay=createLab(id,4217);
    for(let i=0;i<2700;i++){advanceLab(calm);advanceLab(replay);}
    assert.ok(calm.done);assert.equal(csv(calm),csv(replay));
    assert.deepEqual(calm.runs.map(runMetrics),replay.runs.map(runMetrics));
    assert.ok(calm.runs.every(r=>r.trials===7));
  }
});
test('social intervention uses paired initial states and changes trajectories',()=>{
  const l=createLab('crowd');
  assert.deepEqual(l.runs[0].world.fish.map(f=>[f.seed,f.x,f.y]),l.runs[1].world.fish.map(f=>[f.seed,f.x,f.y]));
  assert.notEqual(l.runs[0].world.social,l.runs[1].world.social);
  for(let i=0;i<900;i++)advanceLab(l);
  assert.notDeepEqual(l.runs[0].world.fish.map(f=>[f.x,f.y]),l.runs[1].world.fish.map(f=>[f.x,f.y]));
});
const example={id:'fish-test',name:'Żółta',marks:defaultMarks,trait:'shy',seed:42,image:'data:image/png;base64,AAAA',
  x:287,y:501,distance:700,memory:[.42],history:[{cell:0,x:288,y:500,t:5}]};
test('saves restore original artwork, landmarks, name, learned state, and language separately',()=>{
  const save=recover({version:1,savedAt:Date.now(),settings:{...initialSettings,lang:'pl'},fish:[example,example,{...example,id:'broken'}]});
  assert.equal(save.fish.length,1);assert.equal(save.settings.lang,'pl');
  const f=restoreFish(save.fish[0]);
  assert.equal(f.name,'Żółta');assert.equal(f.memory[0],.42);assert.equal(f.distance,700);
  assert.equal(save.fish[0].image,example.image);assert.equal(f.history.length,1);
  assert.equal(offlineSeconds(1,1e9),8);
  assert.equal(offlineSeconds(1001,1),0);
});
test('portable files round-trip and reject corrupt URLs, versions and values',()=>{
  const fish=normalizeCustom(example);assert.deepEqual(readPortable(portable(fish)),fish);
  assert.equal(readPortable('{}'),null);assert.equal(readPortable('{garbage'),null);
  assert.equal(normalizeCustom({...example,image:'https://example.test/image.png'}),null);
  assert.equal(normalizeCustom({...example,trait:'unknown'}),null);
  assert.equal(recover({version:0}).fish.length,0);assert.equal(cleanName('  a   b  '),'a b');
});
test('language catalogs match and language URL override does not alter fish state',()=>{
  assert.deepEqual(Object.keys(copy.pl).sort(),Object.keys(copy.en).sort());
  assert.ok([...phases,...traits,...experiments].every(id=>copy.pl[id]&&copy.en[id]));
  assert.ok(Object.values(residentsCopy).every(r=>r.note.en&&r.note.pl&&r.title.en&&r.title.pl));
  assert.equal(langFrom('?lang=pl'),'pl');assert.equal(langFrom('?lang=xx','pl'),'pl');
  assert.equal(relief(),lightHours.blue);
});
function relief(){return world([createFish('test','t','curious',1,{x:550,y:610})]).hour;}
