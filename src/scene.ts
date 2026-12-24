import { HEIGHT, WIDTH, SURFACE, clamp, randomSeed, preferences, phaseFor, cellCentre, type Fish, type Point, type World } from './world.ts';
import { swim, type FishTexture } from './drawing.ts';

export type View='pond'|'water'|'bed';
type Camera={x:number;y:number;zoom:number};
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const motes=Array.from({length:104},(_,i)=>{
  const r=randomSeed(i*877+521);
  return {x:r()*WIDTH,y:SURFACE+27+r()*(HEIGHT-SURFACE-58),size:.5+r()*1.9,z:r(),s:r()};
});
const c1=(w:number,h:number)=>{const a=document.createElement('canvas');a.width=w;a.height=h;return a;};
function asset(path:string){
  const i=new Image();i.decoding='async';i.src='./art/'+path;return i;
}
const night=asset('night.webp'),day=asset('day.webp'),root=asset('willow-root.webp');
const speciesIds=['bullhead','carp','ruffe','monkey','tubenose','roach','crayfish','mussel'] as const;
const species=new Map(speciesIds.map(id=>[id,asset('species/'+id+'.webp')]));
const loaded=(im:HTMLImageElement|undefined):im is HTMLImageElement=>!!im&&im.complete&&im.naturalWidth>0;
const palette={
  morning:{day:.67,rays:.51,night:.12,sky:'#9da5be20'},
  day:{day:1,rays:.64,night:0,sky:'#fcf1c005'},
  gold:{day:.53,rays:.67,night:.10,sky:'#f0a75c26'},
  blue:{day:0,rays:.38,night:0,sky:'#74a9d309'},
  midnight:{day:0,rays:.23,night:.39,sky:'#252b793e'},
};
const cycles=[{h:0,key:'midnight'},{h:5.7,key:'midnight'},{h:7,key:'morning'},{h:12,key:'day'},{h:16.5,key:'gold'},{h:18.8,key:'blue'},
  {h:20.8,key:'midnight'},{h:24,key:'midnight'}] as const;
export function light(hour:number){
  const i=Math.max(1,cycles.findIndex(p=>hour<=p.h));
  const a=cycles[i-1]!,b=cycles[i]!,x=clamp((hour-a.h)/(b.h-a.h));
  const t=x*x*(3-2*x),p=palette[a.key],q=palette[b.key];
  return {day:lerp(p.day,q.day,t),rays:lerp(p.rays,q.rays,t),night:lerp(p.night,q.night,t),sky:palette[phaseFor(hour)].sky};
}
const strips=c1(96,240);
{
  const c=strips.getContext('2d')!;
  const g=c.createLinearGradient(0,0,96,0);
  g.addColorStop(0,'#a5dbd900');g.addColorStop(.47,'#d0edda8a');g.addColorStop(1,'#93c4d000');
  c.fillStyle=g;c.fillRect(0,0,96,240);c.globalCompositeOperation='destination-in';
  const taper=c.createLinearGradient(0,0,0,240);
  taper.addColorStop(0,'#ffffff00');taper.addColorStop(.18,'#fff9');taper.addColorStop(.72,'#fff2');taper.addColorStop(1,'#ffffff00');
  c.fillStyle=taper;c.fillRect(0,0,96,240);
}
function rgb(screen:CanvasRenderingContext2D,path:HTMLImageElement,waterline:number){
  const h=path.naturalHeight,w=path.naturalWidth,split=Math.round(h*waterline);
  screen.drawImage(path,0,0,w,split,0,0,WIDTH,SURFACE);
  screen.drawImage(path,0,split,w,h-split,0,SURFACE,WIDTH,HEIGHT-SURFACE);
}
type SceneOptions={view?:View;selected?:string|null;follow?:boolean; trails?:boolean; heat?:number[]; focus?:Point; quality?:number; frozen?:boolean};
const leaves=[
  [135,871,81,1.08],[1456,886,170,-1],[1517,808,102,-1.2],[132,789,100,1],
  [1308,907,72,-1.04],[270,915,61,1.05],
] as const;

export class Scene{
  readonly ready=Promise.allSettled([night.decode(),day.decode(),root.decode(),...Array.from(species.values()).map(im=>im.decode())]);
  private canvas:HTMLCanvasElement;
  private background=c1(WIDTH,HEIGHT);
  private tone='';
  private camera:Camera={x:850,y:500,zoom:1};
  private drawn={x:850,y:500,s:1,w:1600,h:1000};
  private ordered:Fish[]=[];
  readonly textures=new Map<string,FishTexture>();
  constructor(canvas:HTMLCanvasElement){this.canvas=canvas;}
  setTexture(id:string,tex:FishTexture|null){
    if(tex)this.textures.set(id,tex);else this.textures.delete(id);
  }
  texture(f:Fish):FishTexture|undefined{
    const speciesId=f.species??(f.id.startsWith('lab-')?'roach':null);
    const im=speciesId?species.get(speciesId):undefined;
    return loaded(im)?{image:im,width:im.naturalWidth,height:im.naturalHeight,axis:.52}:this.textures.get(f.id);
  }
  project(p:Point){
    const c=this.drawn;
    return {x:(p.x-c.x)*c.s+c.w/2,y:(p.y-c.y)*c.s+c.h/2};
  }
  unproject(p:Point){
    const c=this.drawn;
    return {x:(p.x-c.w/2)/c.s+c.x,y:(p.y-c.h/2)/c.s+c.y};
  }
  private backdrop(hour:number){
    const look=light(hour);
    const key=`${Math.round(look.day*24)}/${Math.round(look.night*20)}/${look.sky}/${loaded(night)}/${loaded(day)}`;
    if(key!==this.tone){
      this.tone=key;
      const c=this.background.getContext('2d')!;
      c.fillStyle='#132e32';c.fillRect(0,0,WIDTH,HEIGHT);
      if(loaded(night))rgb(c,night,.274);
      if(loaded(day)&&look.day>.007){c.globalAlpha=look.day;rgb(c,day,.257);c.globalAlpha=1;}
      if(look.night){c.fillStyle=`rgba(4,8,31,${look.night})`;c.fillRect(0,0,WIDTH,HEIGHT);}
      c.fillStyle=look.sky;c.fillRect(0,0,WIDTH,HEIGHT);
    }
    return look;
  }
  private vegetation(c:CanvasRenderingContext2D,t:number){
    c.save();c.lineCap='round';
    for(const [x,y,tall,sign] of leaves){
      const sway=Math.sin(t*.56+x*.015)*10;
      for(let i=0;i<5;i++){
        const d=(i-2)*9,tip=x+sign*(25+i*5)+sway;
        const spread=tall*(.7+i*.071);
        c.strokeStyle=['#7b896543','#8d956263','#455b4668'][i%3]!;
        c.lineWidth=1.2+i*.43;c.beginPath();c.moveTo(x+d,y);
        c.quadraticCurveTo(x+d*.8,y-spread*.59,tip+d,y-spread);c.stroke();
      }
    }
    c.restore();
  }
  private sprite(c:CanvasRenderingContext2D,f:Fish,w:World,quality:number){
    const tex=this.texture(f);
    if(!tex)return;
    const age=w.time-f.birth;
    const reveal=clamp(age/1.2+.22,.22,1);
    const size=f.size*lerp(.88,1.07,f.z)*lerp(.63,1,reveal);
    c.globalAlpha=lerp(.70,.99,f.z)*reveal;
    swim(c,tex,f.x,f.y-(1-reveal)*49,size,f.heading,f.phase,f.turn,f.speed/92,quality);
    c.globalAlpha=1;
  }
  private picture(c:CanvasRenderingContext2D,w:World,options:SceneOptions){
    const glow=this.backdrop(w.hour),t=options.frozen?0:w.time,quality=options.quality??1;
    c.drawImage(this.background,0,0);
    c.save();c.beginPath();c.rect(0,SURFACE,WIDTH,HEIGHT-SURFACE);c.clip();
    c.globalCompositeOperation='screen';
    c.globalAlpha=glow.rays;
    for(let i=0;i<5;i++){
      const origin=590+i*131+Math.sin(t*.31+i)*49;
      c.save();c.translate(origin,SURFACE-22);c.transform(1,0,-.32+Math.sin(t*.16+i)*.092,1,0,0);
      c.drawImage(strips,-90,0,111+i*31,470+i*23);c.restore();
    }
    c.globalAlpha=1;
    const reflection=glow.day<.35?'#f4c8885c':'#d9e8a761';
    for(let i=0;i<24;i++){
      const x=294+i*47+Math.sin(t*.7+i)*21;
      const y=SURFACE+3+(i%6)*3.9+Math.sin(t*.73+i)*3.5;
      c.fillStyle=i%4===0?'#a1cbd460':reflection;
      c.fillRect(x,y,7+(i*17%44),.6+(i%4)*.31);
    }
    c.globalCompositeOperation='source-over';
    for(let i=0;i<(quality>.75?motes.length:51);i++){
      const m=motes[i]!;
      const x=(m.x+t*(1+m.s*3.4))%WIDTH,y=m.y+Math.sin(t*.35+m.z*22)*11;
      c.globalAlpha=.12+m.z*.32;c.fillStyle=m.s>.62?'#dce2a8':'#a0cad3';
      c.beginPath();c.arc(x,y,m.size,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;
    if(options.heat){
      for(const [i,n] of options.heat.entries()){
        if(n<.025)continue;
        const p=cellCentre(i);
        const g=c.createRadialGradient(p.x,p.y,5,p.x,p.y,122);
        g.addColorStop(0,`rgba(255,199,97,${Math.min(.53,n*.65)})`);g.addColorStop(1,'#ffc46000');
        c.fillStyle=g;c.fillRect(p.x-123,p.y-123,246,246);
      }
    }
    if(options.trails){
      for(const f of w.fish){
        if(f.path.length<2)continue;
        c.strokeStyle=options.selected===f.id?'#fae2aea8':'#82cbc58c';c.lineWidth=1.65;
        c.beginPath();c.moveTo(f.path[0]!.x,f.path[0]!.y);
        for(let i=1;i<f.path.length;i++)c.lineTo(f.path[i]!.x,f.path[i]!.y);
        c.stroke();
      }
    }
    this.ordered.length=0;this.ordered.push(...w.fish);this.ordered.sort((a,b)=>a.z-b.z);
    for(const f of this.ordered)if(f.z<.64)this.sprite(c,f,w,quality);
    this.vegetation(c,t);
    if(loaded(root)){
      c.globalAlpha=.74;c.drawImage(root,1123,737,435,219);c.globalAlpha=1;
    }
    const mussel=species.get('mussel');
    if(loaded(mussel)){c.globalAlpha=.7;c.drawImage(mussel,675,931,62,47);c.globalAlpha=1;}
    for(const f of this.ordered)if(f.z>=.64)this.sprite(c,f,w,quality);
    for(const food of w.food){
      const age=Math.max(0,w.time-food.born);
      for(let i=0;i<Math.min(food.amount,11);i++){
        const y=food.y-(1-clamp(age/.86))*57+Math.sin(age*3+i*1.6)*8;
        c.globalAlpha=.6+(i%3)*.10;c.fillStyle=i%2?'#e7cf91':'#cfac68';
        c.beginPath();c.arc(food.x+Math.sin(i*2.7)*i*2.8+Math.sin(age+i)*3,y+(i%4)*5,1.9+(i%3)*.45,0,Math.PI*2);c.fill();
      }
    }
    c.globalAlpha=1;
    for(const p of w.pulses){
      const age=Math.max(0,w.time-p.t);
      const power=clamp(1-age/3);
      if(!power)continue;
      c.lineWidth=1.1;c.strokeStyle=`rgba(194,229,218,${power*.57})`;
      for(let j=0;j<3;j++){
        const r=Math.max(1,age*(26+j*17));
        c.beginPath();c.ellipse(p.x,p.y,r,r*.49,0,0,Math.PI*2);c.stroke();
      }
      if(p.kind==='release')for(let j=0;j<12;j++){
        const x=p.x+(j-6)*4+Math.sin(age+j)*7,y=p.y-age*(34+j%3*13)+(j%4)*9;
        c.beginPath();c.arc(x,y,1.4+j%4*.75,0,Math.PI*2);c.stroke();
      }
    }
    if(options.focus){
      c.setLineDash([6,7]);c.strokeStyle='#ffdea4aa';c.lineWidth=1.5;c.beginPath();
      c.ellipse(options.focus.x,options.focus.y,38,23,0,0,Math.PI*2);c.stroke();c.setLineDash([]);
    }
    const selected=w.fish.find(f=>f.id===options.selected);
    if(selected){
      c.strokeStyle='#f8e9be87';c.lineWidth=1.4;
      c.beginPath();c.ellipse(selected.x,selected.y,selected.size*.64,selected.size*.30,0,0,Math.PI*2);c.stroke();
    }
    c.restore();
  }
  render(w:World,options:SceneOptions={}){
    const c=this.canvas.getContext('2d',{alpha:false})!;
    const cw=this.canvas.clientWidth,ch=this.canvas.clientHeight;
    if(cw<2||ch<2)return;
    const dpr=Math.min(devicePixelRatio||1,options.quality===.64?1:1.55);
    const W=Math.round(cw*dpr),H=Math.round(ch*dpr);
    if(this.canvas.width!==W||this.canvas.height!==H){this.canvas.width=W;this.canvas.height=H;}
    const wide=cw/ch,baseScale=Math.max(cw/WIDTH,ch/HEIGHT);
    const view=options.view??'pond',f=w.fish.find(f=>f.id===options.selected);
    let goal:Camera={x:wide<1?.70*WIDTH:WIDTH/2,y:Math.min(HEIGHT/2,ch/baseScale/2+8),zoom:1};
    if(view==='water')goal={x:wide<1?975:850,y:587,zoom:1.25};
    if(view==='bed')goal={x:wide<1?1190:1090,y:753,zoom:1.62};
    if(f&&options.follow)goal={x:f.x,y:f.y+(wide<.8?ch*.17/(baseScale*1.47):0),zoom:1.47};
    const s=options.frozen?1:.066;
    this.camera.x=lerp(this.camera.x,goal.x,s);this.camera.y=lerp(this.camera.y,goal.y,s);this.camera.zoom=lerp(this.camera.zoom,goal.zoom,s);
    const scale=baseScale*this.camera.zoom;
    const x=clamp(this.camera.x,cw/scale/2,WIDTH-cw/scale/2),y=clamp(this.camera.y,ch/scale/2,HEIGHT-ch/scale/2);
    this.drawn={x,y,s:scale,w:cw,h:ch};
    c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#1b2b31';c.fillRect(0,0,cw,ch);
    c.translate(cw/2,ch/2);c.scale(scale,scale);c.translate(-x,-y);
    this.picture(c,w,options);
  }
  snapshot(target:HTMLCanvasElement,w:World){
    const c=target.getContext('2d')!;
    c.setTransform(target.width/WIDTH,0,0,target.height/HEIGHT,0,0);
    this.picture(c,w,{quality:1});c.setTransform(1,0,0,1,0,0);
  }
  heat(f:Fish,w:World){return preferences(f,w.hour);}
}
