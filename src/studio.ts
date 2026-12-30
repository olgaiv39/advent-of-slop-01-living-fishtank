import { DRAW_H, DRAW_W, decodeImage, defaultMarks, flood, outline, removePaper, rig, swim, type FishTexture, type Landmarks, type Outline } from './drawing.ts';
import { icon } from './icons.ts';
import { cleanName, type Custom } from './storage.ts';
import type { Copy } from './copy.ts';
import { clamp, traits, type Trait } from './world.ts';

type Tool='pen'|'eraser'|'fill'|'landmarks';
export type Draft={name:string;image:string;marks:Landmarks;trait:Trait|'surprise';texture:FishTexture;id?:string};
const inks=['#233e41','#d59451','#b5474a','#5a8978','#6b7baf','#f3dfad','#fff9ec'];
const option=(value:string,label:string)=>`<option value="${value}">${label}</option>`;
export class Studio {
  readonly ink=document.createElement('canvas');
  private ctx:CanvasRenderingContext2D;
  private preview:HTMLCanvasElement|null=null;
  private marks=structuredClone(defaultMarks);
  private before:ImageData[]=[];
  private after:ImageData[]=[];
  private mode:Tool='pen';
  private active:number|null=null;
  private last={x:320,y:180};
  private cursor={x:320,y:180};
  private dirty=true;
  private tex:FishTexture|null=null;
  private id?:string;
  private name='';
  private trait:Draft['trait']='surprise';
  private colour=inks[0]!;
  private width=10;
  private mark:keyof Landmarks='head';
  private removeBg=true;
  private message:keyof Copy|null=null;
  private session=0;
  private readonly host:HTMLElement;
  private readonly commit:(draft:Draft)=>boolean;
  constructor(host:HTMLElement,commit:(draft:Draft)=>boolean){
    this.host=host;
    this.commit=commit;
    this.ink.width=DRAW_W;this.ink.height=DRAW_H;this.ink.id='ink';this.ink.tabIndex=0;
    this.ctx=this.ink.getContext('2d',{willReadFrequently:true})!;
    this.ink.addEventListener('pointerdown',e=>{
      if(this.active!==null||e.button!==0)return;
      e.preventDefault();this.ink.focus({preventScroll:true});
      this.active=e.pointerId;this.ink.setPointerCapture(e.pointerId);
      this.last=this.position(e);this.cursor=this.last;
      if(this.mode==='pen'||this.mode==='eraser')this.checkpoint();
      this.action(this.last,e);
    });
    this.ink.addEventListener('pointermove',e=>{
      if(this.active!==e.pointerId)return;
      const p=this.position(e);
      if(this.mode!=='fill')this.action(p,e);
      this.last=p;this.cursor=p;
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'] as const)this.ink.addEventListener(ev,()=>{
      this.active=null;this.dirty=true;
    });
    this.ink.addEventListener('keydown',e=>{
      const dir:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      const move=dir[e.key];
      if(move){
        e.preventDefault();this.last=this.cursor;
        this.cursor={x:clamp(this.cursor.x+move[0]*9,0,DRAW_W-1),y:clamp(this.cursor.y+move[1]*9,0,DRAW_H-1)};
        if(e.shiftKey){if(this.mode==='pen'||this.mode==='eraser')this.checkpoint();this.action(this.cursor);}
        this.updateMarks();
      }else if(e.key===' '||e.key==='Enter'){
        e.preventDefault();this.last=this.cursor;
        if(this.mode==='pen'||this.mode==='eraser')this.checkpoint();
        this.action(this.cursor);
      }
    });
  }
  async open(c:Copy,existing?:Custom){
    const session=++this.session;
    this.id=existing?.id;this.name=existing?.name??'';this.trait=existing?.trait??'surprise';
    this.before=[];this.after=[];this.mode='pen';this.marks=structuredClone(existing?.marks??defaultMarks);
    this.ctx.clearRect(0,0,DRAW_W,DRAW_H);this.tex=null;this.dirty=true;this.message=null;
    this.render(c);
    if(existing){
      try{
        const img=await decodeImage(existing.image);
        if(this.session!==session)return;
        this.ctx.drawImage(img,0,0,DRAW_W,DRAW_H);this.dirty=true;
      }catch{this.status('badFile',c);}
    }
  }
  private read(){return this.ctx.getImageData(0,0,DRAW_W,DRAW_H);}
  private checkpoint(){
    if(this.message){this.message=null;const status=this.host.querySelector('.studio-status');if(status)status.textContent='';}
    this.before.push(this.read());if(this.before.length>18)this.before.shift();
    this.after=[];this.historyButtons();
  }
  private historyButtons(){
    const undo=this.host.querySelector<HTMLButtonElement>('[data-studio=undo]');
    const redo=this.host.querySelector<HTMLButtonElement>('[data-studio=redo]');
    if(undo)undo.disabled=!this.before.length;if(redo)redo.disabled=!this.after.length;
  }
  private travel(redo:boolean){
    const from=redo?this.after:this.before,to=redo?this.before:this.after,frame=from.pop();
    if(frame){to.push(this.read());this.ctx.putImageData(frame,0,0);this.dirty=true;}
    this.historyButtons();
  }
  private position(e:PointerEvent){
    const r=this.ink.getBoundingClientRect();
    return {x:clamp((e.clientX-r.left)/r.width*DRAW_W,0,DRAW_W-1),y:clamp((e.clientY-r.top)/r.height*DRAW_H,0,DRAW_H-1)};
  }
  private action(p:{x:number;y:number},e?:PointerEvent){
    if(this.mode==='landmarks'){
      this.marks[this.mark]={x:p.x/DRAW_W,y:p.y/DRAW_H};this.dirty=true;this.updateMarks();return;
    }
    if(this.mode==='fill'){
      const frame=this.read();
      const colour=[1,3,5].map(i=>parseInt(this.colour.slice(i,i+2),16));
      if(flood(frame.data,DRAW_W,DRAW_H,Math.floor(p.x),Math.floor(p.y),[...colour,255])){
        this.checkpoint();this.ctx.putImageData(frame,0,0);this.dirty=true;
      }
      return;
    }
    const c=this.ctx,pressure=e?.pointerType==='pen'?clamp(e.pressure,.18,1):.66;
    c.save();c.lineCap='round';c.lineJoin='round';
    c.globalCompositeOperation=this.mode==='eraser'?'destination-out':'source-over';
    c.fillStyle=c.strokeStyle=this.colour;
    c.lineWidth=this.width*(this.mode==='eraser'?1.65:1)*(.52+pressure*.72);
    c.beginPath();c.moveTo(this.last.x,this.last.y);c.lineTo(p.x,p.y);c.stroke();
    c.beginPath();c.arc(p.x,p.y,c.lineWidth/2,0,2*Math.PI);c.fill();c.restore();
    this.dirty=true;
  }
  private updateMarks(){
    const display=this.host.querySelector<HTMLElement>('.marks');
    if(!display)return;display.hidden=this.mode!=='landmarks';
    for(const k of ['head','tail','centre'] as const){
      const el=display.querySelector<HTMLElement>('[data-mark='+k+']')!;
      el.style.left=this.marks[k].x*100+'%';el.style.top=this.marks[k].y*100+'%';
    }
    const cursor=this.host.querySelector<HTMLElement>('.cursor');
    if(cursor){cursor.style.left=this.cursor.x/DRAW_W*100+'%';cursor.style.top=this.cursor.y/DRAW_H*100+'%';}
  }
  private setTool(tool:Tool){
    this.mode=tool;
    for(const b of this.host.querySelectorAll<HTMLButtonElement>('[data-tool]'))b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
    const guide=this.host.querySelector<HTMLElement>('#mark-help');
    if(guide)guide.hidden=tool!=='landmarks';
    this.updateMarks();
  }
  private status(key:keyof Copy,c:Copy){this.message=key;this.host.querySelector<HTMLElement>('.studio-status')!.textContent=c[key];}
  render(c:Copy){
    this.host.innerHTML=`
      <div class="studio-layout">
        <section class="canvas-side">
          <div class="tools" aria-label="${c.draw}">
            ${(['pen','eraser','fill'] as const).map(tool=>`<button data-tool="${tool}" type="button">${c[tool]}</button>`).join('')}
            <label class="picker"><span class="sr">${c.brushColor}</span><input id="ink-colour" type="color" value="${this.colour}" aria-label="${c.brushColor}"></label>
            <label class="width"><span>${c.width}</span><input id="ink-width" type="range" min="2" max="42" value="${this.width}"></label>
            <button type="button" class="icon" data-studio="undo" aria-label="${c.undo}" title="${c.undo}">${icon('undo')}</button>
            <button type="button" class="icon" data-studio="redo" aria-label="${c.redo}" title="${c.redo}">${icon('redo')}</button>
            <button data-studio="clear" type="button">${c.clear}</button>
          </div>
          <div class="paper">
            <div class="marks" aria-hidden="true" hidden>
              ${(['head','centre','tail'] as const).map(m=>`<span data-mark="${m}">${c[m]}</span>`).join('')}
            </div><span class="cursor" aria-hidden="true"></span>
          </div>
          <div class="palette" aria-label="${c.brushColor}">
            ${inks.map(col=>`<button type="button" class="swatch" aria-label="${c.brushColor} ${col}" title="${col}" data-colour="${col}" style="--ink:${col}"></button>`).join('')}
            <select id="outline" aria-label="${c.outline}">${option('',c.outline)}${(['bullhead','carp','shoal','imaginary'] as const).map(n=>option(n,c[n])).join('')}</select>
          </div>
          <p class="hint">${c.instructions}</p>
          <div class="tools tools-secondary">
            <button type="button" data-tool="landmarks">${c.landmarks}</button>
            <button type="button" data-studio="flip">${c.flip}</button>
            <button data-studio="import" type="button">${c.importArt}</button>
            <input id="image-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            <label class="check"><input id="remove-bg" type="checkbox" ${this.removeBg?'checked':''}> ${c.paper}</label>
          </div>
          <label id="mark-help" class="mark-help" hidden><select id="landmark" aria-label="${c.landmarks}">${(['head','centre','tail'] as const).map(n=>option(n,c[n])).join('')}</select><span>${c.markHint}</span></label>
        </section>
        <section class="preview-side">
          <p class="label">${c.preview}</p>
          <canvas width="380" height="245" id="swim-preview" aria-label="${c.preview}"></canvas>
          <label>${c.fishName}<input id="fish-name" maxlength="30" placeholder="${c.nameHint}" autocomplete="off"></label>
          <label>${c.personality}<select id="personality">${option('surprise',c.surprise)}${traits.map(n=>option(n,c[n])).join('')}</select></label>
          <button type="button" class="primary" data-studio="release">${this.id?c.save:c.release}</button>
          <p class="hint">${c.drawingLocal}</p><p class="studio-status" role="status">${this.message?c[this.message]:''}</p>
        </section>
      </div>`;
    this.host.querySelector('.paper')!.prepend(this.ink);this.ink.setAttribute('aria-label',c.ink);
    this.preview=this.host.querySelector('#swim-preview');
    const name=this.host.querySelector<HTMLInputElement>('#fish-name')!,persona=this.host.querySelector<HTMLSelectElement>('#personality')!;
    name.value=this.name;persona.value=this.trait;
    name.oninput=()=>{this.name=name.value;};persona.onchange=()=>{this.trait=persona.value as Draft['trait'];};
    const colour=this.host.querySelector<HTMLInputElement>('#ink-colour')!;
    colour.oninput=()=>{this.colour=colour.value;};this.host.querySelector<HTMLInputElement>('#ink-width')!.oninput=e=>{this.width=Number((e.target as HTMLInputElement).value);};
    for(const b of this.host.querySelectorAll<HTMLButtonElement>('[data-colour]'))b.onclick=()=>{colour.value=this.colour=b.dataset.colour!;this.setTool('pen');};
    for(const b of this.host.querySelectorAll<HTMLButtonElement>('[data-tool]'))b.onclick=()=>this.setTool(this.mode==='landmarks'&&b.dataset.tool==='landmarks'?'pen':b.dataset.tool as Tool);
    const landmark=this.host.querySelector<HTMLSelectElement>('#landmark')!;
    landmark.value=this.mark;landmark.onchange=()=>{this.mark=landmark.value as keyof Landmarks;};
    this.host.querySelector<HTMLSelectElement>('#outline')!.onchange=e=>{
      const el=e.target as HTMLSelectElement;
      if(el.value){this.checkpoint();this.ctx.clearRect(0,0,DRAW_W,DRAW_H);outline(this.ctx,el.value as Outline);this.marks=structuredClone(defaultMarks);this.dirty=true;this.updateMarks();}
      el.value='';
    };
    const file=this.host.querySelector<HTMLInputElement>('#image-file')!;
    this.host.querySelector<HTMLInputElement>('#remove-bg')!.onchange=e=>{this.removeBg=(e.target as HTMLInputElement).checked;};
    file.onchange=async()=>{
      const session=this.session,f=file.files?.[0];file.value='';if(!f)return;
      try{
        if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>20_000_000)throw Error();
        const img=await decodeImage(f),s=Math.min((DRAW_W-24)/img.width,(DRAW_H-24)/img.height);
        if(this.session!==session||!this.ink.isConnected)return;
        this.checkpoint();this.ctx.clearRect(0,0,DRAW_W,DRAW_H);
        this.ctx.drawImage(img,(DRAW_W-img.width*s)/2,(DRAW_H-img.height*s)/2,img.width*s,img.height*s);
        if(this.removeBg){const data=this.read();removePaper(data.data,DRAW_W,DRAW_H);this.ctx.putImageData(data,0,0);}
        this.marks=structuredClone(defaultMarks);this.updateMarks();this.dirty=true;
      }catch{this.status('badFile',c);}
    };
    for(const b of this.host.querySelectorAll<HTMLButtonElement>('[data-studio]'))b.onclick=()=>{
      switch(b.dataset.studio){
        case 'undo':this.travel(false);break;
        case 'redo':this.travel(true);break;
        case 'clear':this.checkpoint();this.ctx.clearRect(0,0,DRAW_W,DRAW_H);this.dirty=true;break;
        case 'flip':[this.marks.head,this.marks.tail]=[this.marks.tail,this.marks.head];this.updateMarks();this.dirty=true;break;
        case 'import':file.click();break;
        case 'release':{
          const texture=rig(this.ink,this.marks);
          if(!texture){this.status('noInk',c);break;}
          const success=this.commit({name:cleanName(this.name),image:this.ink.toDataURL('image/png'),marks:structuredClone(this.marks),trait:this.trait,texture,id:this.id});
          if(!success)this.status('full',c);
          break;
        }
      }
    };
    this.setTool(this.mode);this.historyButtons();
  }
  animate(seconds:number,frozen:boolean){
    if(!this.preview)return;
    const c=this.preview.getContext('2d')!,w=this.preview.width,h=this.preview.height;
    const t=frozen?0:seconds;
    if(this.dirty&&this.active===null){this.tex=rig(this.ink,this.marks);this.dirty=false;}
    c.clearRect(0,0,w,h);
    for(let i=0;i<18;i++){
      const x=(i*117+Math.sin(i+t*.6)*11+w)%w,y=(i*47-t*4%h+h)%h;
      c.beginPath();c.fillStyle=i%3?'#a1c9aa30':'#f9d6a64a';c.arc(x,y,.8+i%3*.42,0,Math.PI*2);c.fill();
    }
    if(this.tex){
      const angle=Math.PI+.28*Math.sin(t*.78);
      swim(c,this.tex,w/2+13*Math.sin(t*.96),h*.49+8*Math.sin(t*1.12),w*.66,angle,t*4.4,.74*Math.sin(t*.9));
    }
  }
}
