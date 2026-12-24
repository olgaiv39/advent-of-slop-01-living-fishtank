import { decodeImage, swim } from './drawing.ts';
import { type Scene } from './scene.ts';
import { portable, type Custom } from './storage.ts';
import type { Fish, World } from './world.ts';

export function download(blob:Blob,name:string){
  const href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(href),3000);
}
function surface(w:number,h:number){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function png(canvas:HTMLCanvasElement,name:string){
  return new Promise<void>((ok,fail)=>canvas.toBlob(b=>{
    if(!b){fail(new Error('PNG encoding failed'));return;}
    download(b,name);ok();
  },'image/png'));
}
function rule(c:CanvasRenderingContext2D,x:number,y:number,n:number){
  c.strokeStyle='#c9a976';c.lineWidth=1.5;c.beginPath();c.moveTo(x,y);c.lineTo(x+n,y);c.stroke();
}
export async function postcard(scene:Scene,w:World,caption:string,heading:string,edition:string,location:string){
  await scene.ready;
  const shot=surface(2400,1500);scene.snapshot(shot,w);
  const c=shot.getContext('2d')!;
  c.strokeStyle='#fff0c69e';c.lineWidth=2;c.strokeRect(45,45,2310,1410);
  const wash=c.createLinearGradient(0,1150,0,1450);wash.addColorStop(0,'#00141600');wash.addColorStop(1,'#001416cc');
  c.fillStyle=wash;c.fillRect(47,1150,2306,299);
  rule(c,97,1282,112);
  c.fillStyle='#ffedcd';c.font='61px Georgia, serif';c.fillText(heading,97,1364,1300);
  c.fillStyle='#e7c592';c.font='31px Georgia, serif';c.fillText(edition,101,1413,1300);
  c.textAlign='right';c.fillStyle='#fff0d4';c.font='italic 43px Georgia, serif';
  if(caption)c.fillText(caption,2297,1364,1100);
  c.font='23px system-ui, sans-serif';c.fillText(location,2297,1413,1100);
  await png(shot,'after-hours-postcard.png');
}
export async function fishFile(mode:'json'|'png'|'portrait',d:Custom,f:Fish,scene:Scene,location:string){
  const name=d.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')||'fish';
  if(mode==='json'){download(new Blob([portable(d)],{type:'application/json'}),name+'.fish.json');return;}
  if(mode==='png'){
    const img=await decodeImage(d.image),canvas=surface(img.width,img.height);
    canvas.getContext('2d')!.drawImage(img,0,0);await png(canvas,name+'.png');return;
  }
  const portrait=surface(1500,1000),c=portrait.getContext('2d')!,tex=scene.texture(f);
  const g=c.createRadialGradient(780,480,80,780,480,800);g.addColorStop(0,'#395053');g.addColorStop(1,'#0c1d24');
  c.fillStyle=g;c.fillRect(0,0,1500,1000);c.strokeStyle='#a78c67';c.lineWidth=2;c.strokeRect(42,42,1416,916);
  for(let i=0;i<75;i++){
    c.fillStyle=i%3?'#e1e9cf35':'#c8965c65';c.beginPath();c.arc((i*97+143)%1370+70,(i*157)%740+90,i%3+1,0,Math.PI*2);c.fill();
  }
  if(tex)swim(c,tex,750,450,880,Math.PI,.4,0,.4);
  rule(c,150,756,97);c.fillStyle='#ffedcd';c.font='72px Georgia, serif';c.fillText(d.name,150,836,1190);
  c.fillStyle='#d5b888';c.font='22px system-ui, sans-serif';c.fillText(location,153,888,1190);
  await png(portrait,name+'-portrait.png');
}
