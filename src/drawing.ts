import { clamp } from './world.ts';
export const DRAW_W=640,DRAW_H=360;
export type Mark={x:number;y:number};
export type Landmarks={head:Mark;tail:Mark;centre:Mark};
export type Bounds={x:number;y:number;width:number;height:number};
export type FishTexture={image:CanvasImageSource;width:number;height:number;axis:number};
export type Outline='bullhead'|'carp'|'shoal'|'imaginary';
export const defaultMarks:Landmarks={head:{x:.22,y:.50},tail:{x:.77,y:.50},centre:{x:.50,y:.50}};
export function alphaBounds(data:ArrayLike<number>,width:number,height:number,threshold=12):Bounds|null{
  let l=width,r=-1,t=height,b=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if((data[(y*width+x)*4+3]??0)<threshold)continue;
    if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
  }
  return r>=l?{x:l,y:t,width:r-l+1,height:b-t+1}:null;
}
export function normalizeLandmarks(input:unknown):Landmarks|null{
  if(!input||typeof input!=='object')return null;
  const raw=input as Record<string,unknown>,result={} as Landmarks;
  for(const key of ['head','tail','centre'] as const){
    const p=raw[key] as Partial<Mark>|undefined;
    if(!p||typeof p.x!=='number'||typeof p.y!=='number'||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return null;
    result[key]={x:p.x,y:p.y};
  }
  return result;
}
export function axisFor(bounds:Bounds,width:number,height:number,marks:Landmarks){
  const px=(m:Mark)=>({x:m.x*width,y:m.y*height});
  const h=px(marks.head),t=px(marks.tail),c=px(marks.centre);
  const span=Math.hypot(t.x-h.x,t.y-h.y);
  const diagonal=Math.hypot(bounds.width,bounds.height);
  const fallback=span<Math.max(14,diagonal*.12);
  return {angle:fallback?(marks.head.x>marks.tail.x?Math.PI:0):Math.atan2(t.y-h.y,t.x-h.x),
    x:clamp(c.x,bounds.x,bounds.x+bounds.width),y:clamp(c.y,bounds.y,bounds.y+bounds.height),fallback};
}
export function wave(u:number,phase:number,height:number,turn:number,stride=1){
  const tail=Math.pow(clamp((u-.12)/.88),1.75);
  const magnitude=Math.min(16,height*.18)*clamp(stride,.14,1.55);
  return tail*(Math.sin(phase-u*5.7)*magnitude + clamp(turn,-2.4,2.4)*height*.068);
}
function surface(w:number,h:number){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
}
export function rig(canvas:HTMLCanvasElement,marks:Landmarks):FishTexture|null{
  const c=canvas.getContext('2d',{willReadFrequently:true})!;
  const bounds=alphaBounds(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  if(!bounds)return null;
  const axis=axisFor(bounds,canvas.width,canvas.height,marks);
  const side=Math.ceil(Math.hypot(bounds.width,bounds.height))+8;
  const rotated=surface(side*2,side*2),r=rotated.getContext('2d',{willReadFrequently:true})!;
  r.translate(side,side);r.rotate(-axis.angle);
  r.drawImage(canvas,-axis.x,-axis.y);
  const crop=alphaBounds(r.getImageData(0,0,rotated.width,rotated.height).data,rotated.width,rotated.height)!;
  const result=surface(crop.width,crop.height);
  result.getContext('2d')!.drawImage(rotated,crop.x,crop.y,crop.width,crop.height,0,0,crop.width,crop.height);
  return {image:result,width:crop.width,height:crop.height,axis:clamp((side-crop.y)/crop.height,.13,.87)};
}
export function swim(c:CanvasRenderingContext2D,tex:FishTexture,x:number,y:number,width:number,theta:number,phase:number,turn:number,stride=1,quality=1){
  const yaw=Math.cos(theta);
  const flip=yaw>0?-1:1;
  const narrow=.30+.70*Math.pow(Math.abs(yaw),.66);
  const lean=clamp(Math.sin(theta)*.33,-.33,.33)*(flip<0?1:-1);
  const aspect=tex.height/tex.width;
  width=Math.min(width,width*1.05/aspect);
  const height=width*aspect;
  c.save();
  c.translate(x,y);c.rotate(lean);c.scale(flip*narrow,1);
  const strips=quality>.79?19:12, step=width/strips, sw=tex.width/strips;
  for(let i=0;i<strips;i++){
    const u=i/strips,at=wave(u,phase,height,turn,stride),next=wave((i+1)/strips,phase,height,turn,stride);
    c.save();
    c.transform(1,(next-at)/step,0,1,-width/2+i*step,at);
    c.drawImage(tex.image,i*sw,0,Math.min(sw+.43,tex.width-i*sw),tex.height,0,-height*tex.axis,step+Math.min(.38,(strips-1-i)*.38),height);
    c.restore();
  }
  c.restore();
}
export function flood(data:Uint8ClampedArray,w:number,h:number,x:number,y:number,rgba:readonly number[],tolerance=32,enclosed=true){
  x=Math.floor(x);y=Math.floor(y);
  if(x<0||y<0||x>=w||y>=h)return false;
  const start=y*w+x, base=Array.from(data.subarray(start*4,start*4+4));
  const queue=new Int32Array(w*h),used=new Uint8Array(w*h);
  let head=0,end=1,edge=false;
  used[start]=1;queue[0]=start;
  const enqueue=(at:number)=>{
    if(used[at])return;
    used[at]=1;
    const k=at*4;
    if(base[3]!<16&&data[k+3]!<16||
      base.every((v,i)=>Math.abs(v-data[k+i]!)<=tolerance))queue[end++]=at;
  };
  while(head<end){
    const at=queue[head++]!,cx=at%w,cy=(at/w)|0;
    if(cx===0||cy===0||cx===w-1||cy===h-1)edge=true;
    if(cx>0)enqueue(at-1);if(cx<w-1)enqueue(at+1);
    if(cy>0)enqueue(at-w);if(cy<h-1)enqueue(at+w);
  }
  if(enclosed&&edge&&base[3]!<17)return false;
  for(let i=0;i<end;i++)data.set(rgba,queue[i]!*4);
  return true;
}
export function removePaper(data:Uint8ClampedArray,w:number,h:number){
  const size=w*h, touched=new Uint8Array(size),todo=new Int32Array(size);
  let r=0,n=0;
  function add(i:number){
    if(touched[i])return;
    touched[i]=1;
    const p=i*4,min=Math.min(data[p]!,data[p+1]!,data[p+2]!),max=Math.max(data[p]!,data[p+1]!,data[p+2]!);
    if(data[p+3]!<16||min>=223&&max-min<=30)todo[n++]=i;
  }
  for(let x=0;x<w;x++){add(x);add((h-1)*w+x);}
  for(let y=1;y<h-1;y++){add(y*w);add(y*w+w-1);}
  while(r<n){
    const i=todo[r++]!,x=i%w,y=(i/w)|0;
    data[i*4+3]=0;
    if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w);
  }
}
export function outline(c:CanvasRenderingContext2D,id:Outline){
  const shapes:Record<Outline,[string,string,string]> = {
    bullhead:['M143 182 Q152 134 234 126 Q310 124 389 153 L494 113 Q516 171 486 209 L390 187 Q289 246 178 215 Q144 207 143 182Z',
      'M242 129 Q269 80 292 122 M298 215 Q328 250 348 195 M162 198 Q116 206 106 233 M159 202 Q122 226 127 248','#73815d'],
    carp:['M155 188 Q181 118 283 102 Q357 96 397 159 L493 118 Q516 121 480 178 Q515 221 490 230 L397 194 Q335 264 233 240 Q172 223 155 188Z',
      'M219 121 Q276 54 330 102 M270 231 Q331 271 349 222 M171 199 Q131 212 144 225','#ac8559'],
    shoal:['M146 179 Q228 132 295 138 Q352 140 404 170 L494 123 L468 178 L496 229 L404 192 Q344 220 278 213 Q208 206 146 179Z',
      'M250 145 L290 108 L327 144 M298 212 L342 239 L363 204','#a18c65'],
    imaginary:['M133 170 Q175 99 264 115 Q324 65 375 132 Q397 139 413 164 Q470 171 497 124 Q540 181 495 230 Q462 186 412 196 Q354 253 276 220 Q197 234 133 170Z',
      'M244 112 L228 71 L283 114 M267 223 Q291 269 338 226 M350 144 Q392 172 347 190','#8f779d'],
  };
  const [body,fins,color]=shapes[id];
  c.save();c.lineJoin='round';c.lineCap='round';c.strokeStyle='#435348';c.lineWidth=4;
  c.fillStyle=color;c.globalAlpha=.24;c.fill(new Path2D(body));c.globalAlpha=1;
  c.stroke(new Path2D(body));c.stroke(new Path2D(fins));
  c.fillStyle='#283c35';c.beginPath();c.arc(178,171,5,0,Math.PI*2);c.fill();
  c.restore();
}
export async function decodeImage(source:File|string){
  const url=typeof source==='string'?source:URL.createObjectURL(source);
  const img=new Image();
  img.src=url;
  try {
    await img.decode();
    if(img.width*img.height>28_000_000||img.width<1||img.height<1)throw new Error('Image size');
    return img;
  }finally{if(typeof source!=='string')URL.revokeObjectURL(url);}
}
