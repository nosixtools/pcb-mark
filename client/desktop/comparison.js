'use strict';
(()=>{
 const body=document.body,library=window.drawingLibrary;
 const active=()=>body.classList.contains('comparing');
 const current=()=>points.find(p=>p.id===selected);
 const open=p=>referenceReading(p)?.status==='open';
 const originalEmpty=$('empty').innerHTML,originalClick=$('empty').onclick;
 let owner,loaded=false,session=0,results=new Map(),rect=null,chip=null,drag=null,selecting=false;
 document.querySelector('header>div').insertAdjacentHTML('afterend',
  '<div id="workTabs" role="group" aria-label="工作模式"><button id="makeDrawing" aria-pressed="true">图纸制作</button><button id="compareDrawing" aria-pressed="false">测量对比</button></div>');
 document.querySelector('.identity').insertAdjacentHTML('afterend',
  '<section id="compareBar"><strong id="compareTitle"></strong><span id="compareScope"></span><progress id="compareProgress"></progress><span id="compareCount"></span><button id="openRecord" title="查看本软件导出的 .xlsx 测量记录">打开 Excel</button><button id="reportButton">统计表</button><button id="newComparison">新一轮</button></section>');
 document.querySelector('.bar').insertAdjacentHTML('afterbegin',
  '<button id="compareArea">框选区域</button><button id="compareAll">整板</button><label id="showActual" class="check"><input type="checkbox" id="actualCheck">实测值</label>');
 $('search').insertAdjacentHTML('afterend','<div id="compareColumns"><span>测点</span><span>标准</span><span>实测</span><span>偏差</span></div>');
 const ready=()=>loaded&&owner&&owner===library.currentId();
 function setSelect(on){
  selecting=on;drag=null;gesture=null;
  $('compareArea').classList.toggle('active',on);
  $('compareArea').textContent=on?'取消框选':'框选区域';
  setMode('select');canvas.style.cursor=on?'crosshair':'default';
 }
 function group(id){chip=id;rect=null;setSelect(false)}
 function sync(){
  if(!active())return;
  if(mode!=='select')setMode('select');
  const id=library.currentId();
  if(id===owner)return;
  owner=id;const token=++session;
  results=new Map();loaded=false;group(null);
  if(!id)return;
  library.readComparison(id).then(rows=>{
   if(token!==session||!active())return;
   results=new Map((rows||[]).filter(([,row])=>row.measurement?.status!=='open'&&(Number.isFinite(row.measurement?.resistance_ohm)||Number.isFinite(row.measurement?.voltage_v))));loaded=true;render();
  }).catch(()=>{if(token===session)status('对比记录读取失败，请重新打开图纸')});
 }
 // Never attach repair readings to the reference points or exported drawing.
 function result(p){
  const row=results.get(p.id);
  return row&&row.x===p.x&&row.y===p.y?row.measurement:null;
 }
 function set(p,measurement){
  if(measurement)results.set(p.id,{x:p.x,y:p.y,measurement});
  else results.delete(p.id);
 }
 const commit=()=>library.writeComparison(owner,Array.from(results));
 function inside(p){
  if(rect)return p.x>=rect[0]&&p.x<=rect[2]&&p.y>=rect[1]&&p.y<=rect[3];
  return !chip||p.group===chip;
 }
 function scope(){
  const rows=points.filter(inside);
  if(chip)return rows.sort((a,b)=>a.group_order-b.group_order);
  if(rect){
   if(!boardview&&window.sequenceUI?.rows())return PadNavigation.rowOrder(rows,image.width,image.height);
   const groups=new Map();
   for(const p of rows){
    const key=p.group||p;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(p);
   }
   return [...groups.values()].flatMap(ps=>ps.sort((a,b)=>a.group_order-b.group_order));
  }
  return rows;
 }
 const allowed=p=>!!p&&inside(p)&&!open(p);
 const first=ps=>ps.find(p=>allowed(p)&&!result(p))||ps.find(allowed)||ps[0];
 function change(on){
  if(busy||active()===on)return;
  if(body.classList.contains('adjust'))$('toolsToggle').click();
  body.classList.toggle('comparing',on);
  $('makeDrawing').setAttribute('aria-pressed',String(!on));
  $('compareDrawing').setAttribute('aria-pressed',String(on));

  $('openProject').classList.toggle('primary',on);
  $('empty').innerHTML=on?'<span>＋</span><strong>打开标准图纸</strong><small>从本机图库选择，或打开 .pcbpoints 工程</small>':originalEmpty;
  if(!on)window.sequenceUI?.screenHint();
  $('empty').onclick=on?()=>$('manage').click():originalClick;
  $('dslLive').hidden=true;$('search').value='';selected=null;
  session++;owner=undefined;group(null);render();requestAnimationFrame(fit);
  status(on?'选择芯片或框选区域 · 标准 OPEN 自动跳过 · 实测独立保存在本机':'图纸制作');
 }
 $('makeDrawing').onclick=()=>change(false);
 $('compareDrawing').onclick=()=>change(true);
 $('compareArea').onclick=()=>{if(!busy){setSelect(!selecting);draw();status(selecting?'在图纸上拖动框选测量区域，Esc 取消':'已取消框选')}};
 $('compareAll').onclick=()=>$('allPads').click();
 $('actualCheck').onchange=draw;
 $('newComparison').onclick=async()=>{
  if(busy||!ready()||!results.size)return;
  const id=owner,token=session;
  if(!await window.__TAURI__.core.invoke('ask_discard',{message:'清除本轮的阻值和压降实测记录？标准值将保留。'})||token!==session||id!==owner||busy||!active())return;
  busy=true;
  try{await library.writeComparison(id,[]);results.clear();$('dslLive').hidden=true;status('已开始新一轮对比')}
  catch{status('清除失败，已保留本轮记录')}
  finally{busy=false;render()}
 };
 function coords(e){
  const p=pointAt(e),clamp=n=>Math.max(0,Math.min(1,n));
  return [clamp(p.x/image.width),clamp(p.y/image.height)];
 }
 function box(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]}
 canvas.addEventListener('pointerdown',e=>{
  if(!active()||!selecting||busy||!image||space||e.button!==0)return;
  e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);
  const a=coords(e);drag={a,b:a,id:e.pointerId};
 },true);
 canvas.addEventListener('pointermove',e=>{
  if(drag&&drag.id===e.pointerId){drag.b=coords(e);draw()}
 },true);
 canvas.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  e.stopImmediatePropagation();
  const r=box(drag.a,coords(e));setSelect(false);
  if((r[2]-r[0])*image.width*scale<4||(r[3]-r[1])*image.height*scale<4){draw();return}
  rect=r;chip=null;selected=null;$('search').value='';render();
  status('已框选 '+scope().length+' 点 · 点击开始对比');
 },true);
 canvas.addEventListener('pointercancel',()=>{if(drag){setSelect(false);draw()}});
 window.addEventListener('keydown',e=>{
  if(!active()||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'&&selecting){setSelect(false);draw()}
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.code==='KeyX'){e.preventDefault();e.stopImmediatePropagation()}
 },true);
 for(const event of ['paste','drop'])window.addEventListener(event,e=>{
  if(!active())return;
  e.stopImmediatePropagation();if(event==='drop')e.preventDefault();
 },true);
 function fmt(m){
  if(!m||m.status==='open')return readingText(m)||'—';
  return readingParts(m).join('\n');
 }
 function delta(p){
  const v=window.measureReport?.assess(p);
  return v?.parts?v.parts.join('\n'):'—';
 }
 function color(p){
  return !inside(p)||open(p)?'#98a3b3':window.measureReport?.assess(p).color||'#287de0';
 }
 function overlay(){
  if(!active()||!image)return;
  ctx.save();
  const r=drag?box(drag.a,drag.b):rect;
  if(r){
   const x=tx+r[0]*image.width*scale,y=ty+r[1]*image.height*scale,w=(r[2]-r[0])*image.width*scale,h=(r[3]-r[1])*image.height*scale;
   ctx.fillStyle='#1683ff14';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#087aff';ctx.lineWidth=2;ctx.setLineDash([6,3]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([]);
  }
  window.measureReport?.paint(inside);
  ctx.restore();
 }
 function controls(){
  const live=window.acquisition.active();
  $('makeDrawing').disabled=$('compareDrawing').disabled=live;
  $('dslSkip').textContent=active()?'跳过 · 空格':'OPEN · '+(window.sequenceUI?.shortcut()||'空格');
  if(!active())return;
  if(live&&selecting)setSelect(false);
  const rows=scope(),available=rows.filter(allowed),done=available.filter(result).length;
  const p=current();
  $('compareArea').disabled=$('compareAll').disabled=live||!image;
  $('openRecord').disabled=live;
  $('reportButton').disabled=live||!ready()||!done;
  $('newComparison').disabled=live||!ready()||!results.size;
  $('compareTitle').textContent=[projectMeta?.brand,projectMeta?.model,projectMeta?.board,projectMeta?.location].filter(Boolean).join(' · ')||name||'尚未打开标准图纸';
  $('compareScope').textContent=rect?'框选区域':chip||'整板';
  window.measureReport?.updateLegend();
  $('compareProgress').max=available.length||1;$('compareProgress').value=done;
  $('compareCount').textContent=done+' / '+available.length+' 已测量'+(rows.length>available.length?' · 排除 '+(rows.length-available.length)+' 个标准 OPEN':'');
  $('oldValue').textContent=p?'标准 '+measurementText(p).replace(/^$/, '—')+'\n实测 '+(readingText(result(p))||'—'):'选择测点查看对比';
  $('helpText').textContent=p&&!inside(p)?'此点在测量范围外':open(p)?'标准 OPEN · 自动跳过':p&&delta(p)!=='—'?'偏差（阻值 / 压降） '+delta(p).replace('\n',' / '):p&&!referenceReading(p)?'无标准值，仅记录实测':'实测结果独立保存在本机';
  const verdict=p&&inside(p)&&window.measureReport?.assess(p);
  if(verdict?.reason)$('helpText').textContent=verdict.reason;
  $('helpText').classList.toggle('outOfRange',verdict?.key==='fail');
  $('boardHint').textContent=rect?'拖框重选区域，整板可取消范围':'选择芯片或在图纸上框选测点';
  $('single').hidden=live||!ready()||!allowed(p);
  $('single').textContent=p&&result(p)?'复测此点':'测此点';
  if(!live){
   $('dslStart').textContent=done&&done<available.length?'继续对比':done&&done===available.length?'本轮已完成':'开始对比';
   $('dslStart').disabled=!ready()||done===available.length;
  }
  $('packages').hidden=!!rect||!!chip;
  $('heading').textContent=rect?'区域对比 · '+rows.length+' 点':chip?'芯片对比 · '+chip:'选择芯片';
  const counts=new Map();
  for(const p of points)if(p.group&&!open(p)){
   const totals=counts.get(String(p.group))||[0,0];
   totals[1]++;if(result(p))totals[0]++;
   counts.set(String(p.group),totals);
  }
  for(const btn of $('packages').children){
   const [measured,total]=counts.get(btn.dataset.group)||[0,0];
   btn.querySelector('span').textContent=measured+' / '+total;
  }
 }
 function panel(){
  const list=$('points'),buttons=new Map([...list.children].map(b=>[b.dataset.pointId,b]));
  const fragment=document.createDocumentFragment();
  for(const p of scope()){
   const b=buttons.get(p.id);if(!b)continue;
   const m=result(p);
   b.replaceChildren();b.classList.toggle('excluded',open(p));
   for(const text of [pointLabel(p),fmt(referenceReading(p)),open(p)?'排除':m?fmt(m):'未测量',delta(p)]){
    const span=document.createElement('span');span.textContent=text;b.append(span);
   }
   b.title=pointLabel(p)+' · 标准 '+(measurementText(p)||'—')+' · 实测 '+(readingText(m)||'—');
   const v=window.measureReport?.assess(p);
   if(v){
    b.style.borderLeft='3px solid '+v.color;
    if(v.reason)b.title+=' · '+v.reason;
    if(v.key==='fail'){
     const why=document.createElement('small');why.className='rowFault';why.textContent=v.reason;b.append(why);
    }
   }
   fragment.append(b);
  }
  list.replaceChildren(fragment);
  $('counts').textContent=scope().length+' 个测点';
  $('fileName').textContent=rect?'仅测框内测点':chip?'按引脚顺序测量':'选择芯片或拖框限定测量范围';
 }
 window.comparison={active,restricted:()=>active()&&!!rect,ready,group,sync,scope,allowed,result,set,commit,first,color,overlay,panel,controls};
})();
