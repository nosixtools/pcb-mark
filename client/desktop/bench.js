'use strict';
(()=>{
 const body=document.body, rail=document.querySelector('.list');
 body.classList.add('studio');
 document.querySelector('header small').textContent='0.9.1 · 本地工作台';
 document.querySelector('header b').textContent='HileuPCBMarker';
 document.querySelector('header>div').classList.add('hileuBrand');
 document.querySelector('.hileuBrand').insertAdjacentHTML('afterbegin','<img src="/hileu.png" alt="" width="38" height="38">');
 $('openProject').textContent='打开图纸';$('save').textContent='保存图纸';
 $('captureScreen').textContent='截屏';$('importFile').textContent='导入图纸';
 $('importFile').className='primary';$('captureScreen').className='';
 $('method').add(new Option('实物照片 · 密集引脚','photo'),1);
 $('method').add(new Option('图纸焊盘 · 自动配色','drawing'),2);
 $('manage').textContent='图库';$('labels').checked=false;
 $('empty').innerHTML='<span>＋</span><strong>拖入 PCB 图片</strong><small>或点击导入图纸 · Ctrl + V 粘贴 · Ctrl + Shift + X 截屏</small>';
 $('empty').onclick=()=>$('importFile').click();
 const bar=document.querySelector('.bar');
 const list=$('points');
 list.tabIndex=0;list.setAttribute('aria-label','测量点列表');
 for(const [key,hint] of Object.entries({brand:'填写品牌',model:'填写型号',board:'主板名称或版本',location:'位置或区域'})){
  const input=$('project_'+key);
  input.placeholder=hint;
  input.addEventListener('input',()=>{
   if(viewing)$('fileName').textContent=[projectMeta.brand,projectMeta.model,projectMeta.board,projectMeta.location,name].filter(Boolean).join(' / ');
  });
 }
 bar.insertAdjacentHTML('afterbegin','<button id="again" title="保留人工点、已确认点和测量记录">自动识别</button><button id="toolsToggle">修正</button>');
 bar.insertAdjacentHTML('beforeend','<button id="closeImage" title="清空画布，原图及记录保留在图库">清除图片</button>');
 $('closeImage').onclick=()=>window.drawingLibrary.closeCurrent();
 async function detectAgain(){
  if(busy||!image||boardview)return;
  if(viewing)$('viewDrawing').click();
  $('method').value='auto';
  $('again').disabled=true;$('again').textContent='识别中…';
  try{await $('detect').onclick()}
  finally{$('again').disabled=false;renderPanel()}
 }
 $('again').onclick=detectAgain;
 rail.insertAdjacentHTML('afterbegin',`<div id="inspector">
 <div class="line"><strong id="heading">识别结果</strong><button id="allPads">整板</button></div>
 <div id="packages"></div><div id="boardHint">导入后自动识别焊盘与规则封装</div>
 <div id="detailBox" hidden>
 <svg id="foot" role="group" aria-label="封装俯视图"></svg>
 <div id="pinTools"><button id="origin">设为起点</button><button id="reversePins">反向</button><button id="padStyle">圆形焊盘</button><button id="unpack">解组</button></div>
 </div>
 <div id="reading"><div class="line"><strong id="pinTitle">未选测点</strong><button id="single">测此点</button></div><output id="oldValue">— Ω · — V</output><small id="helpText"></small></div>
 </div>`);
 rail.querySelector('h3').remove();$('search').placeholder='查找测点、引脚或网络';
 $('stage').after($('meter'));
 $('stage').insertAdjacentHTML('afterbegin',`<div id="quickFix"><button data-tool="add">＋ 补点</button><button data-tool="delete">删点</button><button data-tool="roi">框选</button><button id="backOne">撤销</button><button id="forwardOne">重做</button></div><div id="selectionBar" hidden><span id="regionCount"></span><button id="scanRegion">识别选区</button><button id="makeGroup">创建测量组</button><button id="cancelRegion">取消框选</button></div>`);
 const editing=()=>body.classList.contains('adjust');
 const active=()=>points.find(p=>p.id===selected);
 const sorted=g=>points.filter(p=>p.group===g).sort((a,b)=>a.group_order-b.group_order);
 let groups=new Map(),boxes=[],lastImage=null,focused=null;
 function edit(on){
  if(busy)return;
  if(on&&viewing)$('viewDrawing').click();
  body.classList.toggle('adjust',on);$('toolsToggle').textContent=on?'完成修正':'修正';
  setMode('select');render();requestAnimationFrame(fit);
 }
 $('toolsToggle').onclick=()=>edit(!editing());
 $('viewDrawing').hidden=true;
 for(const btn of document.querySelectorAll('[data-tool]'))btn.onclick=()=>{
  if(busy)return;
  if(viewing)$('viewDrawing').click();
  document.querySelector('[data-mode="'+btn.dataset.tool+'"]').click();render();
 };
 $('backOne').onclick=()=>{if(!busy){if(viewing)$('viewDrawing').click();$('undo').click()}};
 $('forwardOne').onclick=()=>{if(!busy)$('redo').click()};
 function regionPoints(){
  if(!roi||!image)return [];
  const [x,y,w,h]=roi;
  return points.filter(p=>p.x*image.width>=x&&p.x*image.width<=x+w&&p.y*image.height>=y&&p.y*image.height<=y+h);
 }
 function cancelRegion(){
  if(busy)return;
  roi=null;gesture=null;setMode('select');render();status('已取消框选');
 }
 $('cancelRegion').onclick=cancelRegion;
 $('scanRegion').onclick=detectAgain;
 window.addEventListener('keydown',e=>{
  if(!window.comparison?.active()&&e.key==='Escape'&&!busy&&(roi||mode==='roi')&&!$('library').open&&!$('captureDialog').open)cancelRegion();
 });
 function nextGroup(){
  let n=1;while(points.some(p=>p.group==='U'+n||p.label.startsWith('U'+n+'-')))n++;
  return 'U'+n;
 }
 function number(ps,g,manual){
  ps.forEach((p,j)=>{
   p.original_label??=p.label;p.group=g;p.group_order=j+1;p.label=g+'-'+String(j+1).padStart(2,'0');
   if(manual)p.review_status='confirmed';
  });
 }
 function group(photo){
  if(photo){
   const sets=new Map();
   for(const p of points)if(p.photoGroup&&!p.group){
    if(!sets.has(p.photoGroup))sets.set(p.photoGroup,[]);
    sets.get(p.photoGroup).push(p);
   }
   for(const ps of [...sets.values()].sort((a,b)=>b.length-a.length)){
    if(ps.length<2)continue;
    const sides=['left','bottom','right','top'];
    ps.sort((a,b)=>sides.indexOf(a.leadSide)-sides.indexOf(b.leadSide)||
     ({left:a.y-b.y,bottom:a.x-b.x,right:b.y-a.y,top:b.x-a.x})[a.leadSide]);
    number(ps,nextGroup(),false);
   }
   return;
  }
  if(roi||boardview)return;
  for(const ps of footprintCandidates(points,image.width,image.height))
   number(PadNavigation.perimeterOrder(ps,image.width,image.height,false),nextGroup(),false);
 }
 $('makeGroup').onclick=()=>{
  if(busy||!roi||boardview)return;
  if(viewing)$('viewDrawing').click();
  const ps=regionPoints();
  if(ps.length<2)return;
  const existing=ps[0].group;
  const same=existing&&ps.every(p=>p.group===existing)&&sorted(existing).length===ps.length;
  const key=same?existing:nextGroup();
  if(!same){
   checkpoint();
   const order=PadNavigation.localOrder(ps,image.width,image.height,selected);
   number(order,key,true);
   for(const p of order)p.measurementOnly=true;
   dirty=true;revision++;
  }
  roi=null;$('search').value='';focusGroup(sorted(key));autosave();
  status((same?'已打开 ':'已创建 ')+key+' · '+ps.length+' 点，点击「连续测此组」只测这一区域');

 };
 function modify(action){
  const p=active();if(!p?.group||busy||boardview)return;
  const ps=sorted(p.group);checkpoint();
  if(action==='unpack')for(const q of ps){q.label=q.original_label||q.label;delete q.group;delete q.group_order;delete q.measurementOnly;delete q.photoGroup;delete q.leadSide;q.review_status='confirmed'}
  if(action==='padStyle'){const round=!p.roundPad;for(const q of ps){q.roundPad=round;q.review_status='confirmed'}}
  if(action==='origin'||action==='reversePins'){
   const first=action==='origin'?ps.indexOf(p):0;
   const order=ps.slice(first).concat(ps.slice(0,first));
   if(action==='reversePins')order.splice(1,order.length-1,...order.slice(1).reverse());
   number(order,p.group,true);
  }
  changed();status('已更新 · 测量记录仍跟随原测点，可撤销');
 }
 for(const id of ['origin','reversePins','unpack','padStyle'])$(id).onclick=()=>modify(id);
 function bounds(ps){
  const xs=ps.map(p=>p.x*image.width),ys=ps.map(p=>p.y*image.height);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 }
 function focusGroup(ps){
  if(busy)return;
  if(window.comparison?.active()){window.comparison.group(ps[0].group);$('search').value=''}
  const [x,y,X,Y]=bounds(ps),w=canvas.clientWidth,h=canvas.clientHeight;
  scale=Math.min(10,w*.65/Math.max(1,X-x),h*.65/Math.max(1,Y-y));
  tx=w/2-(x+X)*scale/2;ty=h/2-(y+Y)*scale/2;
  setMode('select');choosePoint(window.comparison?.active()?window.comparison.first(ps):ps.find(p=>!referenceReading(p))||ps[0]);
 }
 $('allPads').onclick=()=>{if(!busy){if(window.comparison?.active())window.comparison.group(null);else roi=null;selected=null;setMode('select');$('search').value='';fit();render()}};
 $('single').onclick=()=>window.acquisition.single();
 function pick(p){
  if(window.acquisition.active())window.acquisition.pick(p);
  else if(!busy)choosePoint(p);
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!image||e.button!==0||space)return;
  const pos=pointAt(e),p=hit(pos);
  if(window.acquisition.active()){
   e.stopImmediatePropagation();if(p&&(!p.photoGroup||!hideLead(p)))pick(p);return;
  }
  if(!busy&&!window.comparison?.restricted()&&mode==='select'&&!editing()&&(!p||p.photoGroup&&hideLead(p))){
   const box=boxes.find(b=>pos.x>=b.x&&pos.x<=b.X&&pos.y>=b.y&&pos.y<=b.Y);
   if(box&&!box.ps.some(q=>q.id===selected)){e.stopImmediatePropagation();focusGroup(box.ps)}
  }
 },true);
 $('points').addEventListener('click',e=>{
  if(!window.acquisition.active())return;
  const p=points.find(p=>p.id===e.target.dataset.pointId);if(p){e.stopImmediatePropagation();pick(p)}
 },true);
 function hideLead(p){
  const current=focused;
  if(current?.photoGroup&&p.group!==current.group&&mode==='select'&&!editing())return true;
  return p.group&&mode==='select'&&!editing()&&Math.min(...(p.bbox_px||[0,0,3,3]).slice(2))*scale<4&&p.id!==selected&&p.group!==current?.group;
 }
 function overlay(){
  if(mode!=='select'||editing()||window.comparison?.active())return;
  ctx.save();ctx.font='600 12px Segoe UI';
  for(const b of boxes){
   const x=tx+b.x*scale,y=ty+b.y*scale,w=(b.X-b.x)*scale,h=(b.Y-b.y)*scale;
   if(w<20||h<20||w>canvas.clientWidth*.9||h>canvas.clientHeight*.9||b.ps.some(q=>q.id===selected))continue;
   ctx.strokeStyle='#55d9ff';ctx.lineWidth=1.5;ctx.strokeRect(x,y,w,h);
   ctx.fillStyle='#0867d8';const text=b.g+' · '+b.ps.length;
   ctx.fillRect(x,y-19,ctx.measureText(text).width+12,19);ctx.fillStyle='white';ctx.fillText(text,x+6,y-5);
  }
  ctx.restore();
 }
 function diagram(ps){
  const svg=$('foot');svg.replaceChildren();
  const [x,y,X,Y]=bounds(ps),k=250/Math.max(X-x,Y-y,1);
  svg.setAttribute('viewBox','-171 -171 342 342');
  function node(tag,attrs,text){
   const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [key,v] of Object.entries(attrs))e.setAttribute(key,v);
   if(text!=null)e.textContent=text;svg.append(e);return e;
  }
  const bodyW=(X-x)*k-52,bodyH=(Y-y)*k-52;
  if(bodyW>60&&bodyH>36&&ps.every(p=>Math.abs((p.x*image.width-(x+X)/2)*k)>=bodyW/2||Math.abs((p.y*image.height-(y+Y)/2)*k)>=bodyH/2)){
   node('rect',{x:-bodyW/2,y:-bodyH/2,width:bodyW,height:bodyH,rx:9,fill:'#f0f4fa',stroke:'#dce4ed','pointer-events':'none'});
   node('text',{x:0,y:5,'text-anchor':'middle','font-size':15,'font-weight':600,fill:'#425572','pointer-events':'none'},active().label.slice(0,16));
   if(bodyH>88)node('text',{x:0,y:27,'text-anchor':'middle','font-size':12,fill:'#647b96','pointer-events':'none'},measurementText(active())||'待测量');
  }
  const layout=new Map();
  if(ps.every(p=>p.leadSide)){
   for(const side of ['left','right','top','bottom']){
    const vertical=side==='left'||side==='right';
    const row=ps.filter(p=>p.leadSide===side).sort((a,b)=>vertical?a.y-b.y:a.x-b.x);
    row.forEach((p,j)=>{
     const axis=(j-(row.length-1)/2)*Math.min(250/row.length,26);
     const offset=(side==='left'||side==='top'?-1:1)*(vertical?(X-x):(Y-y))*k/2;
     layout.set(p,vertical?[offset,axis]:[axis,offset]);
    });
   }
  }
  const pitch=Math.min(16,Math.max(4,700/ps.length));
  for(const p of ps){
   const [cx,cy]=layout.get(p)||[(p.x*image.width-(x+X)/2)*k,(p.y*image.height-(y+Y)/2)*k];
   const box=p.bbox_px,wide=box?box[2]>box[3]:Math.abs(cx)>Math.abs(cy);
   const size=Math.min(pitch,box?Math.max(4,Math.min(box[2],box[3])*k):pitch);
   const long=Math.min(32,box?Math.max(size,Math.max(box[2],box[3])*k):size*1.7);
   const w=p.roundPad?size:wide?long:size,h=p.roundPad?size:wide?size:long;
   const chosen=p.id===selected;
   const el=node('rect',{x:cx-w/2,y:cy-h/2,width:w,height:h,rx:p.roundPad?size/2:2,fill:window.comparison?.active()?window.comparison.color(p):chosen?'#ff543f':referenceReading(p)?'#169563':p.review_reasons?.includes('low_contrast')?'#ee9000':'#4796e8',stroke:chosen?'#a83120':'none','data-id':p.id});
   el.onclick=()=>pick(p);
   const n=p.pin_number||p.group_order;
   if(layout.size){
    const tip=document.createElementNS('http://www.w3.org/2000/svg','title');tip.textContent=p.label;el.append(tip);
    if(!chosen&&((n!==1&&n%5!==0)||Math.abs(n-active().group_order)<=2))continue;
   }
   const label=node('text',{x:cx+(wide?Math.sign(cx)*28:0),y:cy+(wide?0:Math.sign(cy)*27),'text-anchor':'middle','dominant-baseline':'central','font-size':layout.size?13:Math.min(13,pitch*.88),fill:chosen?'#d93d22':'#425572','font-weight':chosen?700:500},n);
   label.onclick=()=>pick(p);
  }
 }
 function added(p){
  const g=active()?.group;
  if(!g||boardview||active()?.measurementOnly)return;
  const ps=sorted(g),[x,y,X,Y]=bounds(ps),margin=Math.max(X-x,Y-y)*.17;
  if(p.x*image.width<x-margin||p.x*image.width>X+margin||p.y*image.height<y-margin||p.y*image.height>Y+margin)return;
  // Insert into the closest perimeter segment, preserving the current start and direction.
  let best=Infinity,index=ps.length,near;
  const dist=(a,b)=>Math.hypot((a.x-b.x)*image.width,(a.y-b.y)*image.height);
  for(let j=0;j<ps.length;j++){
   const a=ps[j],b=ps[(j+1)%ps.length],cost=dist(a,p)+dist(p,b)-dist(a,b);
   if(cost<best){best=cost;index=j+1;near=dist(a,p)<dist(p,b)?a:b}
  }
  if(near?.bbox_px){const [,,w,h]=near.bbox_px;p.bbox_px=[Math.round(p.x*image.width-w/2),Math.round(p.y*image.height-h/2),w,h]}
  if(near?.leadSide){p.leadSide=near.leadSide;p.photoGroup=near.photoGroup}
  p.roundPad=near?.roundPad;ps.splice(index,0,p);number(ps,g,true);
 }
 function syncTools(){
  for(const btn of document.querySelectorAll('[data-tool]'))btn.classList.toggle('active',btn.dataset.tool===mode);
 }
 function renderPanel(){
  window.comparison?.sync();
  if(image!==lastImage){$('dslLive').hidden=true;$('dslPoint').textContent='';$('dslValue').textContent='';$('dslProgress').value=0;lastImage=image;body.classList.remove('adjust');$('toolsToggle').textContent='修正'}
  const current=active(),g=current?.group,live=window.acquisition.active();
  focused=current;rail.classList.toggle('hasGroup',!!g);

  groups=new Map();boxes=[];
  for(const p of points)if(p.group){if(!groups.has(p.group))groups.set(p.group,[]);groups.get(p.group).push(p)}
  const panel=$('packages');panel.hidden=false;panel.replaceChildren();
  for(const [key,ps] of [...groups].sort(([a],[b])=>String(a).localeCompare(String(b),'zh',{numeric:true}))){
   ps.sort((a,b)=>a.group_order-b.group_order);
   if(ps.length>=3&&!boardview&&!ps.some(p=>p.measurementOnly)){
    const [x,y,X,Y]=bounds(ps),gap=Math.max(4,Math.min(X-x,Y-y)*.1);
    const dx=Math.max(gap,...ps.map(p=>(p.bbox_px?.[2]||0)*.54)),dy=Math.max(gap,...ps.map(p=>(p.bbox_px?.[3]||0)*.54));
    boxes.push({x:x-dx,y:y-dy,X:X+dx,Y:Y+dy,g:key,ps});
   }
   if(g&&key!==g&&!window.comparison?.active())continue;
   const b=document.createElement('button');b.dataset.group=key;b.className=key===g?'active':'';
   const type=ps.some(p=>p.measurementOnly)?'测量组':boardview?'板图':ps.some(p=>p.bbox_px?.[2]>p.bbox_px?.[3])&&ps.some(p=>p.bbox_px?.[3]>p.bbox_px?.[2])?'四边':'双排';
   b.textContent=key+'   ·   '+(ps.every(p=>p.bbox_px)||boardview?type+'  ':'')+ps.length+' 点';
   const count=document.createElement('span');const compare=window.comparison?.active()?window.comparison:null;
   count.textContent=ps.filter(p=>compare?compare.result(p):referenceReading(p)).length+' / '+ps.filter(p=>!compare||referenceReading(p)?.status!=='open').length;b.append(count);
   b.onclick=()=>focusGroup(ps);b.disabled=live;panel.append(b);
  }
  $('heading').textContent=g?(current.measurementOnly?'测量组 · '+g:'封装对照'):'封装与测量组 · '+groups.size;
  $('allPads').disabled=live||!image;
  $('detailBox').hidden=!g;
  $('foot').hidden=!!current?.measurementOnly;
  if(g&&!current.measurementOnly)diagram(groups.get(g));
  $('pinTools').hidden=live||!!boardview;
  $('padStyle').hidden=!!current?.measurementOnly;
  $('padStyle').textContent=current?.roundPad?'矩形焊盘':'圆形焊盘';
  $('boardHint').textContent=g?(boardview?'按板图引脚显示':'数字为测量顺序 · 点击焊盘定位'):points.length?'点击封装或散点 · 框选可手动成组':'导入图片后自动识别焊盘和规则封装';
  if(current?.photoGroup)$('boardHint').textContent='实物引脚 · 序号仅为测量顺序，橙色请复核';
  if(current?.measurementOnly)$('boardHint').textContent='按列表顺序连续测量本组，可选择起点或反向。';
  $('pinTitle').textContent=current?.label||'整板进度';
  $('oldValue').textContent=current?measurementText(current)||'— Ω · — V':points.filter(p=>referenceReading(p)).length+' / '+points.length;
  $('helpText').textContent=live?'点选其他位置可插入单点测量，先抬笔再接触。':referenceReading(current)?.resistance_source==='manual'&&referenceReading(current).status==='open'?'手动跳过并记录为 OPEN，可复测。':referenceReading(current)?.resistance_source==='timeout'?'超时未获得稳定值，已记 OPEN，可复测。':referenceReading(current)?'复测稳定后替换旧值，可撤销。':'连续测量自动跳过已测点。';
  $('single').hidden=live||!current;$('single').textContent=referenceReading(current)?'复测此点':'测此点';
  const region=!!roi&&!boardview&&!live,ps=region?regionPoints():[];
  $('again').hidden=!image||!!boardview||live;
  $('again').textContent=region?'识别选区':points.length?'重新识别':'自动识别';
  $('closeImage').hidden=!image||live;
  $('selectionBar').hidden=!region;
  $('regionCount').textContent='选中 '+ps.length+' 点';
  $('makeGroup').hidden=ps.length<2;
  const key=ps[0]?.group;
  $('makeGroup').textContent=key&&ps.every(p=>p.group===key)&&groups.get(key)?.length===ps.length?'查看 '+key:'创建测量组';
  $('makeGroup').title='把框内已有的点放进同一测量队列，不改变测量值';
  $('forwardOne').hidden=!redo.length;
  if(region)$('boardHint').textContent=ps.length<2?'可先识别选区，或重新框选至少两个测点。':'创建后只连续测量选中的 '+ps.length+' 个点。';
  if(!image)$('boardHint').textContent='导入图片后自动识别焊盘和规则封装';
  else if(!points.length&&!boardview&&!region)$('boardHint').textContent='点击「自动识别」重新检测，或用「重做」恢复。';

  $('quickFix').hidden=!image||live||region;
  $('backOne').disabled=!undo.length;
  for(const btn of document.querySelectorAll('[data-tool]'))btn.classList.toggle('active',btn.dataset.tool===mode);
  $('dslStart').textContent=live?'停止测量':g?'连续测此组':current?'从此点连续测':'连续测量';
  $('toolsToggle').disabled=!image||live;
  $('dslStart').disabled=live?$('dslStart').disabled:!image||!points.length;
  window.comparison?.controls();
 }
 function filter(){
  if(window.comparison?.active()){window.comparison.panel();return}
  const g=active()?.group;
  if(!g||$('search').value)return;
  const list=$('points');
  const rows=new Map([...list.children].map(el=>[el.dataset.pointId,el]));
  list.replaceChildren(...groups.get(g).map(p=>rows.get(p.id)).filter(Boolean));

 }
 window.bench={hideLead,group,render:renderPanel,filter,editing,overlay,added,syncTools};
 window.addEventListener('dragover',e=>e.preventDefault());
 window.addEventListener('drop',e=>{
  e.preventDefault();if(busy||$('library').open)return;
  const f=e.dataTransfer.files[0];if(!f)return;
  if(/\.bvr3?$/i.test(f.name))importBvr(f);
  else if(/\.(png|jpe?g|webp)$/i.test(f.name))importImage(f,{recognize:true});
  else status('请拖入 PNG、JPEG、WebP 或 BVR3 图纸');
 });
 render();
})();
