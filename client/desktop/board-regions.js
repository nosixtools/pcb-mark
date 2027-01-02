'use strict';
// Flat board maps: detect long silk outlines separately from pad colours.
const BoardRegions=(()=>{
 function analyse(rgba,w,h){
  const mask=new Uint8Array(w*h);let green=0,metal=0,flat=0;
  for(let i=0;i<mask.length;i++){
   const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2];
   if(i&&r===rgba[i*4-4]&&g===rgba[i*4-3]&&b===rgba[i*4-2])flat++;
   if(g>60&&g>r+45&&g>b+28){green++;continue}
   if(r>195&&g>155&&b<113||r>=96&&r<=160&&Math.max(Math.abs(r-g),Math.abs(g-b))<9||
     r<35&&g>90&&Math.abs(g-b)<14){mask[i]=1;metal++}
   else if(r>195&&r<246&&Math.max(Math.abs(r-g),Math.abs(g-b))<8)mask[i]=2;
  }
  if(flat<w*h*.46||green<w*h*.24||metal<w*h*.012)return null;
  // Two diamond pads can meet at one pixel along an edge. Keep that
  // connection only where a neighbouring scanline also spans the seam.
  const original=mask.slice();
  function joined(i,j){
   const delta=Math.abs(i-j)===1?w:1;
   return original[i-delta]===1&&original[j-delta]===1||original[i+delta]===1&&original[j+delta]===1;
  }
  const pads=[],stack=[];
  for(let i=0;i<mask.length;i++){
   if(mask[i]!==1)continue;
   stack.push(i);mask[i]=0;
   let x0=w,y0=h,x1=0,y1=0,n=0;
   while(stack.length){
    const j=stack.pop(),x=j%w,y=Math.floor(j/w);
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);n++;
    for(const k of [j-w,j+w,x?j-1:-1,x<w-1?j+1:-1])if(mask[k]===1&&joined(j,k)){mask[k]=0;stack.push(k)}
   }
   const W=x1-x0+1,H=y1-y0+1;
   if(n>=4&&W>=2&&H>=2&&n>=W*H*.29){
    pads.push({x:(x0+x1)/2,y:(y0+y1)/2,w:W,h:H,n});
    if(pads.length>50000)return null;
   }
  }
  function lines(vertical){
   const out=[],width=vertical?h:w,height=vertical?w:h;
   for(let j=0;j<height;j++){
    let start=-1,last=-1;
    for(let i=0;i<=width;i++){
     if(i<width&&mask[vertical?i*w+j:j*w+i]===2){
      if(start<0)start=i;last=i;
     }else if(start>=0&&(i-last>2||i===width)){
      if(last-start>=29)out.push({a:start,b:last,p:j});start=-1;
     }
    }
   }
   return out;
  }
  const inside=([x,y,W,H])=>pads.filter(p=>p.x>=x&&p.x<x+W&&p.y>=y&&p.y<y+H);
  const boxes=[];
  for(const vertical of [false,true]){
   const edges=lines(vertical),stride=vertical?1:w,step=vertical?w:1;
   if(edges.length>6000)return null;
   for(let i=0;i<edges.length;i++){
    const a=edges[i],span=a.b-a.a;
    for(let j=i+1;j<edges.length;j++){
     const b=edges[j],d=b.p-a.p;
     if(d>span*1.4)break;
     if(d<25||Math.abs(a.a-b.a)>4||Math.abs(a.b-b.b)>4)continue;
     const side=x=>{
      let count=0;
      for(let k=a.p;k<=b.p;k++){
       const idx=k*stride+x*step;
       if(mask[idx]===2||mask[idx+step]===2||mask[idx-step]===2)count++;
      }
      return count/d;
     };
     if(side(a.a)<.5||side(a.b)<.5)continue;
     const rect=vertical?[a.p,a.a,d+1,span+1]:[a.a,a.p,span+1,d+1];
     if(boxes.some(r=>r.every((v,k)=>Math.abs(v-rect[k])<=4)))continue;
     if(inside(rect).length>=6)boxes.push(rect);
     if(boxes.length>500)return null;
     break;
    }
   }
  }
  return {boxes,inside,pads};
 }
 // Snap text-split fragments only to rows and columns established by intact pads.
 function layout(pads){
  const sizes=new Map();
  for(const p of pads)if(p.w===p.h)sizes.set(p.w,(sizes.get(p.w)||0)+1);
  const [d,count]=[...sizes].sort((a,b)=>b[1]-a[1])[0]||[0,0];
  if(count<12||count<pads.length*.52)return {pads,grid:false};
  const good=pads.filter(p=>p.w===d&&p.h===d);
  const axis=k=>[...new Set(good.map(p=>p[k]))].sort((a,b)=>a-b);
  const xs=axis('x'),ys=axis('y');
  if(xs.length<3||ys.length<3)return {pads,grid:false};
  const snap=(a,v)=>a.reduce((best,x)=>Math.abs(x-v)<Math.abs(best-v)?x:best,v+1e5);
  const merged=new Map();
  for(const p of pads){
   const x=snap(xs,p.x),y=snap(ys,p.y);
   if(Math.abs(x-p.x)>d*.46||Math.abs(y-p.y)>d*.46||p.w>d*1.4||p.h>d*1.4){
    merged.set(p,p);continue;
   }
   merged.set(x+':'+y,{...p,x,y,w:d,h:d});
  }
  return {pads:[...merged.values()],grid:true};
 }
 return {analyse,layout};
})();
if(typeof module!=='undefined')module.exports=BoardRegions;
else (()=>{
 let source,map,choosing=false,regions=[],start,drag;
 const detect=$('detect').onclick;
 $('quickFix').insertAdjacentHTML('beforeend','<button id="multiArea" hidden>多区识别</button>');
 $('stage').insertAdjacentHTML('beforeend',`<div id="areaActions" hidden>
  <span id="areaHint"></span><button id="areaBack">退一个</button>
  <button id="areaRun" class="primary">识别选区</button><button id="areaExit">取消</button></div>`);
 const area=r=>r[2]*r[3];
 const contains=([x,y,w,h],a,b)=>a>=x&&a<x+w&&b>=y&&b<y+h;
 function read(){
  if(!image||boardview||image.width*image.height>12000000)return null;
  if(source===image)return map;
  source=image;
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const pen=c.getContext('2d');pen.drawImage(image,0,0);
  map=BoardRegions.analyse(pen.getImageData(0,0,c.width,c.height).data,c.width,c.height);
  c.width=c.height=1;
  if(map){
   map.boxes.sort((a,b)=>area(a)-area(b));
   map.boxes=map.boxes.filter((r,i,all)=>!all.slice(0,i).some(b=>contains(r,b[0]+b[2]/2,b[1]+b[3]/2)));
  }
  $('multiArea').hidden=!map;
  return map;
 }
 function update(){
  $('areaActions').hidden=!choosing;
  $('areaHint').textContent=regions.length?'已选 '+regions.length+' 区':'点选蓝框或拖动框选';
  $('areaRun').disabled=$('areaBack').disabled=!regions.length;
  $('areaRun').textContent=regions.length?'识别 '+regions.length+' 区':'识别选区';
  document.body.classList.toggle('choosingAreas',choosing);
 }
 function stop(){
  choosing=false;regions=[];start=drag=null;update();
  if(mode==='roi')setMode('select');
 }
 function begin(){
  if(busy||window.comparison.active())return;
  if(!read()){status('多区识别适用于绿底彩色点位图。实物图片请使用框选。');return}
  if(viewing)$('viewDrawing').click();
  if(document.body.classList.contains('adjust'))$('toolsToggle').click();
  selected=roi=null;regions=[];choosing=true;setMode('roi');update();render();
  status('点选一个或多个蓝框，再点识别。没有蓝框时可拖动框选，右键拖动平移。');
 }
 function add(rect){
  if(!rect)return;
  const i=regions.indexOf(rect);
  if(i>=0)regions.splice(i,1);
  else{
   if(regions.some(r=>map.inside(r).some(p=>contains(rect,p.x,p.y)))){
    status('选区内有重复焊盘，请缩小范围或取消已选区域');return;
   }
   regions.push(rect);
  }
  update();draw();
 }
 function run(rects){
  const W=image.width,H=image.height;
  const within=(p,r)=>contains(r,p.x*W,p.y*H);
  const locked=new Set(points.filter(p=>p.group&&(p.drawingReading||p.measurement||p.voltage_measurement||p.source==='manual'||p.review_status==='confirmed')).map(p=>p.group));
  let retained=points.slice(),added=[],skipped=0;
  const names=new Set(points.map(p=>p.group));
  for(const rect of rects){
   const old=retained.filter(p=>within(p,rect));
   const crossing=new Set(retained.filter(p=>p.group&&!within(p,rect)).map(p=>p.group));
   if(old.some(p=>locked.has(p.group)||p.drawingReading||p.measurement||p.voltage_measurement||p.source==='manual'||p.review_status==='confirmed'||
     crossing.has(p.group))){skipped++;continue}
   const {pads,grid}=BoardRegions.layout(map.inside(rect));
   if(!pads.length){skipped++;continue}
   if(pads.length+added.length>5000){status('选区超过 5000 点，请分批识别');return}
   const connector=!grid&&pads.length>=10&&Math.max(rect[2]/rect[3],rect[3]/rect[2])>=2;
   const prefix=connector?'J':'U';let n=1;
   while(names.has(prefix+n))n++;
   const g=old.length&&old[0].group&&old.every(p=>p.group===old[0].group)?old[0].group:prefix+n;
   names.add(g);
   const ps=pads.map(({x,y,w,h})=>{
    const id=crypto.randomUUID();
    return {id,candidate_id:id,x:x/W,y:y/H,bbox_px:[Math.round(x-(w-1)/2),Math.round(y-(h-1)/2),w,h],
     group:g,connector_pad:connector,contactKind:grid?'mapGrid':connector?undefined:'map',roundPad:grid,
     source:'automatic',review_status:'pending',kind:'surface_pad',review_reasons:[]};
   });
   const ordered=PadNavigation.rowOrder(ps,W,H);
   ordered.forEach((p,j)=>{p.group_order=j+1;p.label=g+'-'+String(j+1).padStart(2,'0')});
   retained=retained.filter(p=>!within(p,rect));added.push(...ordered);
  }
  if(!added.length){status('没有新增测点，请检查选区。已确认、已测量和跨区分组会保留');return}
  checkpoint();points=retained.concat(added);nextLabel+=added.length;roi=selected=null;
  stop();changed();sequenceUI.flash();
  status('完成 '+(rects.length-skipped)+' 个区域 · '+added.length+' 个测点'+(skipped?' · 保留或跳过 '+skipped+' 区':'')+'。点击右侧分组查看和测量。');
 }
 $('detect').onclick=async()=>{
  if(!busy&&image&&!comparison.active()&&['auto','drawing'].includes($('method').value)&&read()){
   if(roi){
    const boxes=map.boxes.filter(r=>contains(roi,r[0]+r[2]/2,r[1]+r[3]/2)&&area(r)<=area(roi)*1.35);
    if(boxes.length||map.inside(roi).length>=3)return run(boxes.length?boxes:[roi]);
   }else if(map.boxes.length>1)return begin();
   else if(map.boxes.length===1&&area(map.boxes[0])>image.width*image.height*.45&&
      map.inside(map.boxes[0]).filter(p=>Math.min(p.w,p.h)<12).length>map.inside(map.boxes[0]).length*.6)return run(map.boxes);
   else if(!map.boxes.length&&map.pads.filter(p=>Math.min(p.w,p.h)>=12).length<6&&map.pads.length>=6&&map.pads.length<=1500&&
     map.pads.filter(p=>Math.min(p.w,p.h)<=5).length>map.pads.length*.55)
    return run([[0,0,image.width,image.height]]);
  }
  return detect();
 };
 $('multiArea').onclick=begin;
 $('areaExit').onclick=()=>{stop();render()};
 $('areaBack').onclick=()=>{regions.pop();update();draw()};
 $('areaRun').onclick=()=>{if(!busy&&choosing&&source===image&&regions.length)run(regions)};
 const overlay=bench.overlay;
 bench.overlay=()=>{
  if(!choosing)return overlay();
  ctx.save();
  function box([x,y,w,h],index){
   x=tx+x*scale;y=ty+y*scale;w*=scale;h*=scale;
   ctx.strokeStyle=index?'#36ffd0':'#57c8ff';ctx.lineWidth=index?3:1.5;
   ctx.fillStyle=index?'#24e6be40':'#148bff18';
   ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);
   if(index){
    ctx.fillStyle='#075fc5';ctx.fillRect(x,y,22,18);
    ctx.font='bold 12px sans-serif';ctx.fillStyle='white';ctx.fillText(index,x+5,y+13);
   }
  }
  for(const r of map.boxes)if(!regions.includes(r))box(r,0);
  regions.forEach((r,i)=>box(r,i+1));if(drag)box(drag,regions.length+1);
  ctx.restore();
 };
 const panel=bench.render;
 bench.render=()=>{
  if(choosing&&(source!==image||comparison.active()||busy||mode!=='roi'))stop();
  if(source!==image){source=map=null;$('multiArea').hidden=!image||!!boardview}
  panel();
  if(choosing)$('boardHint').textContent='按点选顺序分组，每组从左到右逐行编号。';
 };
 for(const event of ['pointerdown','pointermove','pointerup','pointercancel']){
  canvas.addEventListener(event,e=>{
   if(!choosing||busy)return;
   if(event==='pointerdown'){
    if(e.button!==0||space)return;
    start=pointAt(e);canvas.setPointerCapture(e.pointerId);
   }
   if(!start)return;
   e.stopImmediatePropagation();
   const p=pointAt(e);
   if(event==='pointermove'){
    const x=Math.max(0,Math.min(start.x,p.x)),y=Math.max(0,Math.min(start.y,p.y));
    drag=[x,y,Math.min(image.width,Math.max(start.x,p.x))-x,Math.min(image.height,Math.max(start.y,p.y))-y];
    draw();return;
   }
   if(event==='pointerup'){
    if(drag&&drag[2]*scale>4&&drag[3]*scale>4)add(drag);
    else add([...regions,...map.boxes].find(r=>contains(r,p.x,p.y)));
   }
   if(event!=='pointerdown'){start=drag=null;draw()}
  },true);
 }
 window.addEventListener('keydown',e=>{
  if(!choosing||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select'))return;
  if(e.key==='Escape')$('areaExit').click();
  else if(e.key==='Enter')$('areaRun').click();
  else return;
  e.preventDefault();e.stopImmediatePropagation();
 },true);
})();
