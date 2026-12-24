export const WIDTH = 1600, HEIGHT = 1000, SURFACE = 274, STEP = 1/40, MAX_FISH = 32;
export const clamp = (x:number,min=0,max=1) => Math.min(max,Math.max(min,x));
export type Point={x:number;y:number};
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const angleDiff=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const TAU=Math.PI*2;
export const traits=['curious','shy','social','independent','adventurous'] as const;
export type Trait=typeof traits[number];
export type Species='bullhead'|'carp'|'ruffe'|'monkey'|'tubenose'|'roach'|'crayfish';
export type Profile={curiosity:number;bold:number;social:number;depth:number;drive:number;rest:number;learning:number;speed:number};
const styles:Record<Trait,readonly number[]>={
  curious:[.88,.64,.50,.53,.78,.26,.88,92],shy:[.35,.24,.63,.79,.53,.68,.59,77],
  social:[.57,.55,.95,.48,.68,.33,.72,91],independent:[.62,.66,.11,.63,.69,.34,.69,87],
  adventurous:[.84,.91,.39,.39,.62,.20,.63,113],
};
export function randomSeed(seed:number){
  let s=seed>>>0;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}
export function makeProfile(trait:Trait,seed:number,aspect=1.8):Profile{
  const random=randomSeed(seed), p=styles[trait].map((v,i)=>i===7?v+(random()-.5)*8:clamp(v+(random()-.5)*.11,.04,.99));
  return {curiosity:p[0]!,bold:p[1]!,social:p[2]!,depth:p[3]!,drive:p[4]!,rest:p[5]!,learning:p[6]!,speed:p[7]!*clamp(.86+aspect*.073,.88,1.14)};
}
export type Activity='wander'|'school'|'seek'|'rest'|'learned'|'avoid'|'inspect';
export type Reward={cell:number;x:number;y:number;t:number};
export type Fish={
  id:string;name:string;trait:Trait;profile:Profile;species?:Species;seed:number;
  x:number;y:number;heading:number;turn:number;speed:number;size:number;phase:number;z:number;
  activity:Activity;distance:number;birth:number;memory:number[];history:Reward[];
  hunger:number;target:Point;timer:number;random:()=>number;path:Point[];pathAt:number; cue:number; cueTarget:Point|null;
};
export type Food=Point&{id:number;born:number;amount:number;initial:number;first:number|null};
export type Pulse=Point&{t:number;kind:'release'|'touch'|'food'};
export type Visit={food:number;fish:string;latency:number;x:number;y:number;t:number};
export type World={fish:Fish[]; food:Food[]; pulses:Pulse[]; visits:Visit[]; ticks:number;time:number;hour:number;social:boolean;nextFood:number};
export const shelters:Point[]=[{x:234,y:813},{x:1319,y:764},{x:1225,y:873}];
export const solids=[{x:55,y:777,r:143},{x:1551,y:744,r:182},{x:1467,y:866,r:97},{x:167,y:897,r:81},{x:1105,y:941,r:57},{x:605,y:937,r:57}];
export const phases=['morning','day','gold','blue','midnight'] as const;
export type Phase=typeof phases[number];
export const lightHours:Record<Phase,number>={morning:7,day:12,gold:16.5,blue:18.8,midnight:0};
export const phaseFor=(h:number):Phase=>h<5.8||h>=20.2?'midnight':h<9?'morning':h<15.2?'day':h<17.8?'gold':'blue';
export const daylight=(h:number)=>clamp(Math.sin((h-5.8)/13.7*Math.PI));
const CELL_X=8,CELL_Y=4, CELLS=CELL_X*CELL_Y;
export const MEMORY_SIZE=CELLS*2;
export const DECAY=Math.log(2)/92;
export function cellAt(x:number,y:number){
  return clamp(Math.floor(x/WIDTH*CELL_X),0,CELL_X-1)+clamp(Math.floor((y-SURFACE)/(HEIGHT-SURFACE)*CELL_Y),0,CELL_Y-1)*CELL_X;
}
export function cellCentre(cell:number):Point{
  const i=cell%CELLS;
  return {x:(i%CELL_X+.5)*WIDTH/CELL_X,y:SURFACE+(Math.floor(i/CELL_X)+.5)*(HEIGHT-SURFACE)/CELL_Y};
}
export const emptyMemory=()=>Array<number>(MEMORY_SIZE).fill(0);
const phaseBank=(h:number)=>daylight(h)>.22?0:CELLS;
export function remember(memory:number[],x:number,y:number,hour:number,rate:number){
  const cell=cellAt(x,y);
  const i=cell+phaseBank(hour);
  memory[i]=clamp((memory[i]??0)+.62*rate*(1-(memory[i]??0)));
  return cell;
}
export function decayMemory(memory:number[],dt:number){
  const d=Math.exp(-DECAY*dt);
  for(let i=0;i<memory.length;i++)memory[i]=(memory[i]??0)*d;
}
export function preferences(fish:Fish,hour:number){
  const offset=phaseBank(hour);
  return Array.from({length:CELLS},(_,i)=>clamp((fish.memory[i+offset]??0)+.29*(fish.memory[i+(offset?0:CELLS)]??0)));
}
export function world(fish:Fish[]=[],hour=18.8,social=true):World{
  return {fish,food:[],pulses:[],visits:[],time:0,ticks:0,hour,social,nextFood:1};
}
export function legalPoint(x:number,y:number,margin=17):Point{
  x=clamp(x,35,WIDTH-35);y=clamp(y,SURFACE+27,HEIGHT-73);
  for(const s of solids){
    const dx=x-s.x,dy=y-s.y,range=s.r+margin,d=Math.hypot(dx,dy);
    if(d<range){
      const theta=d>1e-4?Math.atan2(dy,dx):Math.PI;
      x=s.x+Math.cos(theta)*range;y=s.y+Math.sin(theta)*range;
    }
  }
  return {x:clamp(x,35,WIDTH-35),y:clamp(y,SURFACE+27,HEIGHT-73)};
}
export function createFish(id:string,name:string,trait:Trait,seed:number,p:Point,opts:{species?:Species;size?:number;aspect?:number;profile?:Profile;birth?:number}={}):Fish{
  const random=randomSeed(seed^0x7f4a), start=legalPoint(p.x,p.y);
  const profile=opts.profile??makeProfile(trait,seed,opts.aspect);
  return {id,name,trait,seed,profile,...start,species:opts.species,heading:random()*TAU,turn:0,
    speed:profile.speed*.62,size:opts.size??110,phase:random()*TAU,z:.22+random()*.72,activity:'wander',distance:0,
    birth:opts.birth??-20,memory:emptyMemory(),history:[],hunger:.66,target:legalPoint(start.x+100,start.y-12),
    timer:.6+random()*2,random,path:[],pathAt:0,cue:0,cueTarget:null};
}
const residentSpecs:readonly [Species,Trait,number,number,number][]=[
  ['bullhead','shy',.67,.82,187],['carp','independent',.73,.65,171],['carp','curious',.42,.51,144],
  ['ruffe','independent',.45,.75,94],['monkey','independent',.39,.86,91],['tubenose','shy',.81,.81,79],
  ['roach','social',.51,.49,78],['roach','social',.55,.52,75],['roach','social',.59,.48,71],
  ['roach','social',.53,.56,67],['ruffe','curious',.79,.58,87],['crayfish','shy',.29,.89,73],
];
export function residents(seed=2026){
  return residentSpecs.map(([species,trait,x,y,size],i)=>{
    const f=createFish('resident-'+i,species,trait,seed+i*7919,{x:x*WIDTH,y:y*HEIGHT},{species,size});
    if(species==='bullhead'||species==='monkey'||species==='tubenose'||species==='crayfish'){
      f.profile.depth=species==='crayfish'?.93:.83;
      f.profile.speed*=species==='crayfish'?.30:.76; f.z=.75;
    }
    return f;
  });
}
export function addFood(w:World,p:Point){
  const location=legalPoint(p.x,p.y,25);
  const item:Food={...location,id:w.nextFood++,born:w.time,amount:16,initial:16,first:null};
  w.food.push(item);
  if(w.food.length>8)w.food.shift();
  emit(w,item,'food');
  return item;
}
export function emit(w:World,p:Point,kind:Pulse['kind']){
  w.pulses.push({...p,t:w.time,kind});
  if(w.pulses.length>16)w.pulses.shift();
}
function pickTarget(w:World,f:Fish,light:number){
  const p=f.profile,r=f.random;
  let best=-1, strength=0;
  const offset=phaseBank(w.hour);
  for(let i=0;i<CELLS;i++){
    const s=f.memory[i+offset]!+f.memory[i+(offset?0:CELLS)]!*.29;
    if(s>strength){strength=s;best=i;}
  }
  if(best>=0&&strength>.10&&r()<Math.min(.84,strength*(1.17-p.curiosity*.34)*(.64+f.hunger*.54))){
    const cell=cellCentre(best);
    f.target=legalPoint(cell.x+(r()-.5)*84,cell.y+(r()-.5)*55);
    f.activity='learned';f.timer=3+r()*5;return;
  }
  const wantsShelter=(f.species==='bullhead'&&light>.36?.55:p.rest*.18)+Math.max(0,.5-p.bold)*.36;
  if(r()<wantsShelter){
    const home=shelters.reduce((a,b)=>distance(f,a)<distance(f,b)?a:b);
    f.target=legalPoint(home.x+(r()-.5)*70,home.y+(r()-.5)*50);
    f.activity='rest';f.timer=4+r()*5;return;
  }
  const depth=SURFACE+60+p.depth*(HEIGHT-SURFACE-137);
  f.target=legalPoint(f.x+(r()-.5)*(650+p.curiosity*645),depth+(r()-.5)*(104+p.curiosity*280));
  f.activity=r()<p.curiosity*.30?'inspect':'wander';
  f.timer=2.1+r()*4.1;
}
const groups:Fish[][]=Array.from({length:8*5},()=>[]);
function agentsByCell(fish:Fish[]){
  for(const cell of groups)cell.length=0;
  for(const f of fish)groups[clamp(Math.floor(f.x/200),0,7)+8*clamp(Math.floor(f.y/200),0,4)]!.push(f);
}
function senseFood(w:World,f:Fish){
  let found:Food|undefined,min=(125+170*f.profile.curiosity+85*f.profile.drive)*(f.hunger*.42+.59);
  for(const food of w.food){
    if(food.amount<=0)continue;
    const d=distance(f,food);
    if(d<min){found=food;min=d;}
  }
  return found;
}
function move(w:World,f:Fish,dt:number,light:number){
  decayMemory(f.memory,dt);
  const p=f.profile;
  f.hunger=clamp(f.hunger+dt*.022,.18,.99);
  f.timer-=dt;
  f.cue=Math.max(0,f.cue-dt);
  if(f.timer<=0||distance(f,f.target)<26&&f.activity!=='rest')pickTarget(w,f,light);
  let tx=f.target.x,ty=f.target.y,activity=f.activity;
  const food=senseFood(w,f);
  if(food){
    tx=food.x;ty=food.y;activity='seek';f.cue=1.5;f.cueTarget=food;
    if(distance(f,food)<29&&f.hunger>.25){
      food.amount-=1;
      if(food.first===null)food.first=w.time-food.born;
      if(!w.visits.some(e=>e.food===food.id&&e.fish===f.id)){
        w.visits.push({food:food.id,fish:f.id,latency:w.time-food.born,x:food.x,y:food.y,t:w.time});
        if(w.visits.length>270)w.visits.shift();
      }
      const cell=remember(f.memory,food.x,food.y,w.hour,p.learning);
      f.history.push({cell,x:food.x,y:food.y,t:w.time});
      if(f.history.length>12)f.history.shift();
      f.hunger=clamp(f.hunger-.23,.22);f.cue=3;
    }
  }
  const dx=tx-f.x,dy=ty-f.y,n=Math.max(12,Math.hypot(dx,dy));
  let vx=dx/n,vy=dy/n, alignX=0,alignY=0,cohesionX=0,cohesionY=0,neighbours=0;
  const cellX=clamp(Math.floor(f.x/200),0,7),cellY=clamp(Math.floor(f.y/200),0,4);
  for(let y=Math.max(0,cellY-1);y<=Math.min(4,cellY+1);y++){
    for(let x=Math.max(0,cellX-1);x<=Math.min(7,cellX+1);x++){
      for(const other of groups[x+y*8]!){
        if(other===f)continue;
        const ox=other.x-f.x,oy=other.y-f.y,d=Math.hypot(ox,oy);
        const separation=24+(f.size+other.size)*.12;
        if(d>0&&d<separation){
          const a=(1-d/separation)*1.46;
          vx-=a*ox/d;vy-=a*oy/d;
        }
        if(!food&&w.social&&d<185&&d>15&&p.social>.47&&other.profile.social>.41){
          alignX+=Math.cos(other.heading);alignY+=Math.sin(other.heading);cohesionX+=ox/150;cohesionY+=oy/150;neighbours++;
          if(other.cue>0&&other.cueTarget){
            const cx=other.cueTarget.x-f.x,cy=other.cueTarget.y-f.y;
            const span=Math.max(35,Math.hypot(cx,cy));
            vx+=.42*p.social*cx/span;vy+=.42*p.social*cy/span;
          }
        }
      }
    }
  }
  if(neighbours){
    const weight=p.social*.58/neighbours;
    vx+=weight*(alignX+cohesionX*.64);vy+=weight*(alignY+cohesionY*.64);
    if(activity==='wander')activity='school';
  }
  for(const o of solids){
    const ax=f.x-o.x,ay=f.y-o.y,d=Math.max(.01,Math.hypot(ax,ay)),range=o.r+69;
    if(d<range){
      const repel=Math.pow(1-d/range,1.4)*3.2;
      vx+=repel*ax/d;vy+=repel*ay/d;
    }
  }
  for(const ripple of w.pulses){
    if(ripple.kind!=='touch')continue;
    const ax=f.x-ripple.x,ay=f.y-ripple.y,d=Math.max(.01,Math.hypot(ax,ay)),age=w.time-ripple.t;
    if(d<235&&age<1.6){
      const k=(1-d/235)*(1-age/1.6)*(1.77-p.bold*.75);
      vx+=ax/d*k;vy+=ay/d*k;
      if(k>.31)activity='avoid';
    }
  }
  const inset=84;
  vx+=clamp((inset-f.x)/inset)*2-clamp((f.x-(WIDTH-inset))/inset)*2;
  vy+=clamp((SURFACE+80-f.y)/80)*2-clamp((f.y-(HEIGHT-108))/65)*2;
  const desired=Math.atan2(vy,vx);
  const diff=angleDiff(f.heading,desired);
  const turn=clamp(diff*2.7,-(1.48+p.curiosity*.70),1.48+p.curiosity*.70);
  f.heading+=turn*dt; f.turn=mix(f.turn,turn,Math.min(1,dt*4));
  const duskBoost=f.species==='bullhead'?1.17-light*.52:1;
  const rest=activity==='rest'&&(n<56||light>.60)? .28 : 1;
  const pace=p.speed*rest*duskBoost*(activity==='seek'?1.27:activity==='avoid'?1.35:.84+Math.sin(w.time*.93+f.seed%17)*.085);
  f.speed=mix(f.speed,pace,Math.min(1,dt*1.65));
  f.phase=(f.phase+dt*(2.5+f.speed*.047))%TAU;
  const nx=f.x+Math.cos(f.heading)*f.speed*dt,ny=f.y+Math.sin(f.heading)*f.speed*.70*dt;
  const p2=legalPoint(nx,ny);
  f.distance+=Math.hypot(f.x-p2.x,f.y-p2.y);f.x=p2.x;f.y=p2.y;
  if(food||activity==='avoid'||activity==='school')f.activity=activity;
  else if(f.activity==='school'||f.activity==='avoid'||f.activity==='seek'){f.activity='wander';f.timer=Math.min(f.timer,.72);}
  if(w.time>=f.pathAt){
    f.pathAt=w.time+.26;f.path.push({x:f.x,y:f.y});if(f.path.length>57)f.path.shift();
  }
}
export function advance(w:World,dt=STEP){
  w.ticks++;w.time=w.ticks*dt;
  agentsByCell(w.fish);
  const light=daylight(w.hour);
  for(const fish of w.fish)move(w,fish,dt,light);
  for(let i=w.food.length-1;i>=0;i--)if(w.food[i]!.amount<=0||w.time-w.food[i]!.born>18)w.food.splice(i,1);
  while(w.pulses[0]&&w.time-w.pulses[0].t>5)w.pulses.shift();
}
