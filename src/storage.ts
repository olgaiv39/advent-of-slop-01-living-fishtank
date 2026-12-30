import { MAX_FISH, MEMORY_SIZE, WIDTH, HEIGHT, clamp, createFish, emptyMemory, makeProfile, phases, traits, type Fish, type Phase, type Profile, type Reward, type Trait } from './world.ts';
import { normalizeLandmarks, type Landmarks } from './drawing.ts';

export type Language='en'|'pl';
export type Custom={id:string;name:string;image:string;marks:Landmarks;trait:Trait;seed:number;profile:Profile;size:number;memory:number[];history:Reward[];
  x:number;y:number;heading:number;distance:number};
export type Settings={lang:Language;time:Phase|'auto';hour:number;quality:'auto'|'low';social:boolean;speed:number};
export type History={experiment:string;seed:number;elapsed:number;runs:{label:string;trials:number;discoveries:number;mean:number|null}[]};
export type Save={version:1;savedAt:number;fish:Custom[];settings:Settings;experiments:History[]};
export const initialSettings:Settings={lang:'en',time:'auto',hour:18.8,quality:'auto',social:true,speed:1};
const baseName='after-hours-aquarium', key='pond';
const imagePattern=/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const asObject=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
const number=(x:unknown,low:number,high:number,fallback:number)=>typeof x==='number'&&Number.isFinite(x)?clamp(x,low,high):fallback;
export const cleanName=(x:unknown)=>typeof x==='string'?Array.from(x.trim().replace(/\s+/gu,' ').replace(/[\x00-\x1f\x7f]/g,'')).slice(0,30).join(''):'';
export const langFrom=(query:string,fallback:Language='en')=>{
  const val=new URLSearchParams(query).get('lang');
  return val==='en'||val==='pl'?val:fallback;
};
function validProfile(input:unknown,trait:Trait,seed:number):Profile{
  const fallback=makeProfile(trait,seed),values=asObject(input);
  if(!values)return fallback;
  for(const key of Object.keys(fallback) as (keyof Profile)[]){
    fallback[key]=number(values[key],key==='speed'?45:.04,key==='speed'?142:1,fallback[key]);
  }
  return fallback;
}
export function normalizeCustom(data:unknown):Custom|null{
  const a=asObject(data);
  if(!a||typeof a.id!=='string'||!/^fish-[a-zA-Z0-9-]{1,60}$/.test(a.id)||typeof a.image!=='string'||a.image.length>2_600_000||!imagePattern.test(a.image))return null;
  const name=cleanName(a.name), marks=normalizeLandmarks(a.marks),trait=traits.find(t=>t===a.trait);
  if(!name||!marks||!trait)return null;
  const seed=Math.floor(number(a.seed,1,0xffffffff,2026));
  const memory=emptyMemory();
  if(Array.isArray(a.memory)){
    for(let i=0;i<MEMORY_SIZE;i++)memory[i]=number(a.memory[i],0,1,0);
  }
  const history:Reward[]=Array.isArray(a.history)?a.history.slice(-12).flatMap(v=>{
    const row=asObject(v);
    return row&&typeof row.x==='number'&&typeof row.y==='number'&&Number.isFinite(row.x)&&Number.isFinite(row.y)?
      [{x:clamp(row.x,0,WIDTH),y:clamp(row.y,0,HEIGHT),cell:number(row.cell,0,31,0),t:number(row.t,0,1e9,0)}]:[];
  }):[];
  return {id:a.id,name,marks,trait,seed,profile:validProfile(a.profile,trait,seed),image:a.image,memory,history,
    x:number(a.x,35,WIDTH-35,850),y:number(a.y,304,HEIGHT-73,565),heading:number(a.heading,-1e9,1e9,0),
    distance:number(a.distance,0,1e12,0),size:number(a.size,61,210,134)};
}
export function recover(data:unknown):Save{
  const a=asObject(data),raw=asObject(a?.settings);
  const settings:Settings={...initialSettings};
  if(a?.version!==1||!raw)return {version:1,savedAt:0,fish:[],settings,experiments:[]};
  settings.lang=raw.lang==='pl'?'pl':'en';settings.time=phases.find(x=>x===raw.time)??'auto';
  settings.hour=number(raw.hour,0,23.999,18.8);settings.quality=raw.quality==='low'?'low':'auto';
  settings.social=raw.social!==false;settings.speed=[1,2,4].find(x=>x===raw.speed)??1;
  const seen=new Set<string>();
  const fish=Array.isArray(a.fish)?a.fish.slice(0,MAX_FISH).flatMap(d=>{
    const item=normalizeCustom(d);
    if(!item||seen.has(item.id))return[];
    seen.add(item.id);return[item];
  }):[];
  const experiments:History[]=Array.isArray(a.experiments)?a.experiments.slice(-12).flatMap(d=>{
    const x=asObject(d);
    if(!x||!['remember','relocate','crowd','personalities'].includes(String(x.experiment))||!Array.isArray(x.runs))return [];
    return [{experiment:String(x.experiment),seed:number(x.seed,0,0xffffffff,4217),elapsed:number(x.elapsed,0,65,0),
      runs:x.runs.slice(0,3).flatMap(v=>{const r=asObject(v);return r&&typeof r.label==='string'?
        [{label:r.label.slice(0,24),trials:number(r.trials,0,100,0),discoveries:number(r.discoveries,0,100,0),
          mean:r.mean===null?null:number(r.mean,0,65,0)}]:[];})}];
  }):[];
  return {version:1,savedAt:number(a.savedAt,0,Date.now(),0),fish,settings,experiments};
}
export function restoreFish(data:Custom){
  const f=createFish(data.id,data.name,data.trait,data.seed,data,{size:data.size,profile:{...data.profile}});
  f.heading=data.heading;f.distance=data.distance;f.memory=[...data.memory];f.history=data.history.map(p=>({...p}));
  return f;
}
export function updateCustom(data:Custom,fish:Fish):Custom{
  return {...data,x:fish.x,y:fish.y,heading:fish.heading,distance:fish.distance,memory:[...fish.memory],history:fish.history.map(r=>({...r}))};
}
export function portable(fish:Custom){
  return JSON.stringify({format:'after-hours-fish',version:1,fish},null,2);
}
export function readPortable(json:string){
  if(json.length>2_700_000)return null;
  try {const d=JSON.parse(json);return d.format==='after-hours-fish'&&d.version===1?normalizeCustom(d.fish):null;}
  catch{return null;}
}
export const offlineSeconds=(savedAt:number,now:number)=>clamp((now-savedAt)/1_000,0,8);
const blocked=new Error('Storage blocked');
let once:Promise<IDBDatabase>|undefined;
function db(){
  if(once)return once;
  const req=indexedDB.open(baseName);
  const opening=new Promise<IDBDatabase>((ok,fail)=>{
    const invalidate=()=>{if(once===opening)once=undefined;};
    const reject=(error:unknown)=>{invalidate();fail(error);};
    req.onupgradeneeded=()=>{
      if(once===opening)req.result.createObjectStore('records');
      else req.transaction?.abort();
    };
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(blocked);
    req.onsuccess=()=>{
      const connection=req.result;
      if(once!==opening){connection.close();return;}
      connection.onversionchange=()=>{invalidate();connection.close();};
      connection.onclose=invalidate;
      ok(connection);
    };
  });
  once=opening;
  return opening;
}
type Identity={revision:string}|{legacy:unknown}|null;
export type SaveRecord={kind:'saved';save:Save;identity:Exclude<Identity,null>}|{kind:'empty';identity:null};
type SaveRead=SaveRecord|{kind:'open-failed'|'read-failed'|'blocked'};
type SaveWrite={kind:'written';identity:{revision:string}}|{kind:'conflict';record:SaveRecord};
type Stored={value:unknown}|null;

// Historical saves use plain structured data. Compare the raw legacy record,
// since recovery can normalize away differences and savedAt is not unique.
function sameLegacy(a:unknown,b:unknown):boolean{
  if(Object.is(a,b))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const proto=Object.getPrototypeOf(a);
  if(proto!==Object.getPrototypeOf(b)||(proto!==Object.prototype&&proto!==Array.prototype))return false;
  if(Array.isArray(a)&&Array.isArray(b)&&a.length!==b.length)return false;
  const keys=Object.keys(a),right=b as Record<string,unknown>,left=a as Record<string,unknown>;
  return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&sameLegacy(left[key],right[key]));
}
function identify(record:Stored):Identity{
  if(!record)return null;
  const revision=asObject(record.value)?.revision;
  return typeof revision==='string'?{revision}:{legacy:record.value};
}
function matches(expected:Identity,actual:Identity):boolean{
  if(!expected||!actual)return expected===actual;
  if('revision' in expected)return 'revision' in actual&&expected.revision===actual.revision;
  return 'legacy' in actual&&sameLegacy(expected.legacy,actual.legacy);
}
function observed(record:Stored,identity:Identity):SaveRecord{
  return record&&identity?{kind:'saved',save:recover(record.value),identity}:{kind:'empty',identity:null};
}
export async function readSave():Promise<SaveRead>{
  let connection:IDBDatabase;
  try{connection=await db();}
  catch(error){return {kind:error===blocked?'blocked':'open-failed'};}
  try{
    const record=await new Promise<Stored>((ok,fail)=>{
      const tx=connection.transaction('records','readonly');
      const read=tx.objectStore('records').openCursor(key);
      read.onerror=()=>fail(read.error);
      tx.onerror=()=>fail(tx.error);
      tx.onabort=()=>fail(tx.error);
      tx.oncomplete=()=>ok(read.result);
    });
    return observed(record,identify(record));
  }catch{return {kind:'read-failed'};}
}

export async function writeSave(data:Save,expected:Identity):Promise<SaveWrite>{
  const connection=await db();
  const identity={revision:crypto.getRandomValues(new Uint32Array(4)).join('-')};
  const result=await new Promise<{record:Stored;identity:Identity}|null>((ok,fail)=>{
    const tx=connection.transaction('records','readwrite');
    const store=tx.objectStore('records');
    let conflict:{record:Stored;identity:Identity}|null=null;
    tx.oncomplete=()=>ok(conflict);
    tx.onerror=()=>fail(tx.error);
    tx.onabort=()=>fail(tx.error??new Error('Save interrupted'));
    const read=store.openCursor(key);
    read.onsuccess=()=>{
      try{
        const record=read.result;
        const actual=identify(record);
        if(matches(expected,actual))store.put({...data,...identity},key);
        else conflict={record,identity:actual};
      }catch(error){
        fail(error);
        tx.abort();
      }
    };
  });
  return result?{kind:'conflict',record:observed(result.record,result.identity)}:{kind:'written',identity};
}
