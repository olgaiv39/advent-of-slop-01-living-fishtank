import { STEP, addFood, advance, cellAt, createFish, preferences, world, type Point, type Trait, type World } from './world.ts';

export const experiments=['remember','relocate','crowd','personalities'] as const;
export type Experiment=typeof experiments[number];
export const feedingA={x:633,y:548},feedingB={x:1058,y:627};
export type Run={label:string;world:World;trials:number;targets:Point[]};
export type Lab={id:Experiment;seed:number;runs:Run[];elapsed:number;trial:number;focus:number;paused:boolean;rate:number;done:boolean;target:Point};
const timetable=[2,11,20,29,38,47,56];
export function createLab(id:Experiment,seed=4217):Lab{
  const labels=id==='crowd'?['withSocial','withoutSocial']:id==='personalities'?['curious','shy','independent']:['cohort'];
  const runs=labels.map((label,j)=>{
    const types:Trait[]=id==='personalities'?[label as Trait]:['social','social','curious','social'];
    const fish=types.map((trait,i)=>createFish('lab-'+i,trait,trait,seed+i*587,{x:815+i*74,y:655+(i%2)*37},{size:99-i*4}));
    return {label,world:world(fish,18.8,id!=='crowd'||j===0),trials:0,targets:[]};
  });
  return {id,seed,runs,elapsed:0,trial:0,focus:0,paused:false,rate:2,done:false,target:feedingA};
}
export function feedLab(lab:Lab,p=lab.target){
  lab.target=p;
  for(const run of lab.runs){const item=addFood(run.world,p);run.trials++;run.targets.push({x:item.x,y:item.y});}
}
export function advanceLab(lab:Lab){
  if(lab.paused||lab.done)return;
  lab.elapsed+=STEP;
  if(lab.trial<timetable.length&&lab.elapsed>=timetable[lab.trial]!){
    if(lab.id==='relocate'&&lab.trial===3)lab.target=feedingB;
    feedLab(lab);lab.trial++;
  }
  for(const run of lab.runs)advance(run.world);
  if(lab.elapsed>=65){lab.done=true;lab.paused=true;}
}
export function runMetrics(run:Run){
  const w=run.world;
  const first=new Map<number,number>();
  for(const a of w.visits)if(!first.has(a.food))first.set(a.food,a.latency);
  const times=[...first.values()];
  const mean=times.length?times.reduce((a,b)=>a+b)/times.length:null;
  const last=times.at(-1)??null;
  const heat=Array<number>(32).fill(0);
  for(const f of w.fish)preferences(f,w.hour).forEach((v,i)=>{heat[i]=(heat[i]??0)+v/Math.max(1,w.fish.length);});
  const lastTarget=run.targets.at(-1);
  const cell=lastTarget?cellAt(lastTarget.x,lastTarget.y):null;
  const firstTarget=run.targets[0];
  const old=firstTarget?cellAt(firstTarget.x,firstTarget.y):null;
  return {trials:run.trials,discoveries:first.size,mean,last,heat,learned:cell!==null?heat[cell]!:0,prior:old!==null?heat[old]!:0,
    individuals:new Set(w.visits.map(v=>v.fish)).size};
}
export function csv(lab:Lab){
  return ['experiment,seed,run,fish,food,latency_s,x,y,time_s',...lab.runs.flatMap(r=>r.world.visits.map(v=>
    [lab.id,lab.seed,r.label,v.fish,v.food,v.latency.toFixed(2),v.x.toFixed(1),v.y.toFixed(1),v.t.toFixed(2)].join(',')))].join('\n')+'\n';
}
