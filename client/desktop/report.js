'use strict';
(()=>{
 const states={
  ok:['正常','#08865d'],fail:['异常','#d7373c'],unknown:['无可比值','#bf7400'],
  pending:['未测量','#287de0'],excluded:['排除 / 范围外','#98a3b3']
 };
 const signed=(n,d=2)=>(n>0?'+':'')+Number(n.toFixed(d));
 function assess(p){
  const a=referenceReading(p),b=comparison.result(p),cfg=sequenceUI.prefs();
  const reasons=[],diff=[],parts=['—','—'];
  function verdict(key,reason=''){
   const [label,color]=states[key];
   return {key,label,color,reason,parts:diff.length?parts:null,diff:diff.join(' / ')||'—'};
  }
  if(a?.status==='open')return verdict('excluded','标准 OPEN');
  if(!b)return verdict('pending');
  if(Number.isFinite(a?.resistance_ohm)&&Number.isFinite(b.resistance_ohm)){
   const r=a.resistance_ohm,d=b.resistance_ohm-r;
   const n=r===0?d:d/Math.abs(r)*100,limit=r===0?cfg.zero:cfg.percent;
   const text=signed(n,3)+(r===0?' Ω':'%');
   parts[0]=text;diff.push(text);
   if(Math.abs(n)>limit+1e-9)reasons.push('阻值'+(n>0?'偏高 ':'偏低 ')+text);
  }
  if(Number.isFinite(a?.voltage_v)&&Number.isFinite(b.voltage_v)){
   const mv=(b.voltage_v-a.voltage_v)*1000;
   const text=signed(mv,2)+' mV';
   parts[1]=text;diff.push(text);
   if(Math.abs(mv)>cfg.mv+1e-9)reasons.push('压降'+(mv>0?'偏高 ':'偏低 ')+text);
  }
  if(!diff.length)return verdict('unknown',a?'缺少同类读数':'无标准值');
  return reasons.length?verdict('fail',reasons.join(' · ')):verdict('ok');
 }
 const stamp=d=>d.toLocaleString('sv-SE',{hour12:false});
 function limits(){
  const c=sequenceUI.prefs();
  return '阻值 ±'+c.percent+'%（0 Ω 时 ±'+c.zero+' Ω）  压降 ±'+c.mv+' mV';
 }
 function identity(){
  return ['brand','model','board','location'].map(k=>projectMeta?.[k]||'—').join(' / ')+'  ·  '+(name||'图纸')+'  ·  '+$('compareScope').textContent;
 }
 function paint(inside){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const taken=[],labels=[];
  ctx.font='600 12px "Microsoft YaHei", sans-serif';ctx.textBaseline='middle';
  for(const p of points){
   if(!inside(p)||!comparison.result(p))continue;
   const v=assess(p),fail=v.key==='fail';
   const x=tx+p.x*image.width*scale,y=ty+p.y*image.height*scale;
   if(x<0||x>w||y<0||y>h)continue;
   if(fail){
    ctx.fillStyle=v.color;ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='white';ctx.fillText('!',x-2,y);
   }
   if(fail||$('actualCheck').checked)labels.push({p,x,y,v,priority:(p.id===selected?2:0)+(fail?1:0)});
  }
  for(const {p,x,y,v} of labels.sort((a,b)=>b.priority-a.priority)){
   const fault=v.key==='fail';
   const text=fault?pointLabel(p)+'  '+v.reason:readingText(comparison.result(p));
   const width=Math.min(w-12,ctx.measureText(text).width+14);
   const left=Math.max(4,Math.min(x+10,w-width-4));
   for(const off of fault?[-23,24,-46,47,-69,70]:[17]){
    const cy=y+off;
    if(cy<12||cy>h-12||taken.some(b=>Math.abs(b.cy-cy)<22&&left<b.end&&left+width>b.left))continue;
    taken.push({left,end:left+width,cy});
    ctx.strokeStyle=v.color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(Math.max(left,Math.min(left+width,x)),cy);ctx.stroke();
    ctx.fillStyle=v.color;ctx.fillRect(left,cy-10,width,20);
    ctx.fillStyle='white';ctx.fillText(text,left+7,cy,width-14);break;
   }
  }
 }
 const legend=document.createElement('canvas');
 legend.id='readingLegend';legend.setAttribute('aria-label','测量状态图例及记录信息');
 $('stage').after(legend);
 function updateLegend(){
  if(!comparison.active())return;
  const w=legend.clientWidth,h=legend.clientHeight,d=window.devicePixelRatio||1;
  if(!w||!h)return;
  legend.width=Math.round(w*d);legend.height=Math.round(h*d);
  const ctx=legend.getContext('2d');ctx.scale(d,d);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  ctx.font='600 12px "Microsoft YaHei", sans-serif';ctx.textBaseline='middle';
  let x=10;
  for(const [label,color] of Object.values(states)){
   ctx.fillStyle=color;ctx.fillRect(x,9,10,10);
   ctx.fillStyle='#243953';ctx.fillText(label,x+15,14);x+=ctx.measureText(label).width+29;
  }
  const devices=new Set(),times=[];
  for(const p of comparison.scope()){
   const m=comparison.result(p);if(!m)continue;
   if(m.device)devices.add(m.device);
   if(m.captured_at)times.push(m.captured_at);
  }
  times.sort();
  const range=times.length?stamp(new Date(times[0]))+(times.length>1?' – '+stamp(new Date(times.at(-1))):''):'未测量';
  ctx.font='12px "Microsoft YaHei", sans-serif';
  ctx.fillText(limits(),x+5,14,Math.max(1,w-x-12));
  ctx.fillStyle='#425875';ctx.fillText(identity()+'   ·   '+[...devices].join(' / ')+'   ·   '+range,10,36,w-20);
 }
 new ResizeObserver(updateLegend).observe(legend);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="measureStats" aria-labelledby="statsTitle">
  <div class="statsHead"><div><h2 id="statsTitle">测量统计</h2><div id="statsBoard"></div></div><button id="statsDismiss" aria-label="关闭统计">×</button></div>
  <div id="statsSummary"></div><div id="statsLimits"></div>
  <div id="statsRows"><table><thead><tr></tr></thead><tbody></tbody></table></div>
  <div class="statsFoot"><span id="statsHint"></span><div><button id="recordsFolder">打开记录目录</button> <button id="statsSave" class="primary">导出 Excel</button></div></div>
 </dialog>`);
 const dialog=$('measureStats'),tbody=dialog.querySelector('tbody');
 const titles=['测点','标准值','实测值','偏差','结果','异常原因 / 说明','设备与测量时间','图纸阻值'];
 for(const title of titles){
  const th=document.createElement('th');th.textContent=title;dialog.querySelector('thead tr').append(th);
 }
 let snapshot;
 function show(){
  if(busy||!comparison.active()||!comparison.ready()||dialog.open)return;
  const rows=[],count={ok:0,fail:0,unknown:0,pending:0,excluded:0};
  for(const p of comparison.scope()){
   const m=comparison.result(p),v=assess(p);count[v.key]++;
   if(!m||v.key==='excluded')continue;
   const time=m.captured_at?stamp(new Date(m.captured_at)):'—';
   rows.push({v,drawing:p.drawingReading,standard:referenceReading(p),actual:m,cells:[pointLabel(p)+(p.connectorTemplate?' (脚 '+p.pin_number+')':''),measurementText(p)||'—',readingText(m),v.diff,v.label,v.reason||'—',(m.device||'—')+' · '+time,drawingOhmsText(p)]});
  }
  const time=new Date(),board=identity(),limit=limits();
  const summary='已测 '+rows.length+'   ·   正常 '+count.ok+'   ·   异常 '+count.fail+'   ·   无可比值 '+count.unknown+'   ·   未测 '+count.pending+'   ·   排除 '+count.excluded;
  snapshot={time,board,limit,summary,rows};
  display(snapshot,stamp(time),false);
 }
 function display({board,limit,summary,rows},when,history){
  $('statsTitle').textContent=history?'历史测量统计 · 只读':'测量统计';
  $('statsSave').hidden=history;
  $('statsBoard').textContent=board;
  $('statsSummary').textContent=summary;
  $('statsLimits').textContent=limit+'    ·    '+when;
  $('statsHint').textContent='双击表格或按 '+sequenceUI.keyName(sequenceUI.prefs().close)+' 关闭';
  tbody.replaceChildren();
  for(const {v,cells} of rows){
   const tr=tbody.insertRow();tr.dataset.state=v.key;
   cells.forEach((text,i)=>{
    const td=tr.insertCell();td.textContent=text;
    if(i===4||i===5){td.style.color=v.color;td.style.fontWeight='600'}
    if(i===0)td.style.borderLeft='4px solid '+v.color;
   });
  }
  dialog.showModal();$('statsRows').scrollTop=0;
 }
 $('reportButton').onclick=show;
 function historicalRow([label,result,reason,r,s,ratio,dr,a,b,dv,device,date,refSource,source,drawing]){
  const key=Object.keys(states).find(k=>states[k][0]===result);
  const value=(ohm,mv,origin)=>ohm==null&&mv==null?'—':readingText({
   resistance_ohm:ohm,voltage_v:mv==null?null:mv/1000,resistance_source:origin==='估算'?'estimated':'reported'
  });
  const diff=[];
  if(ratio!=null)diff.push(signed(ratio*100,3)+'%');
  else if(dr!=null)diff.push(signed(dr,3)+' Ω');
  if(dv!=null)diff.push(signed(dv)+' mV');
  // The Excel serial stores local wall time, without a UTC offset.
  const time=date==null?'—':new Date(Math.round((date-25569)*86400000)).toISOString().slice(0,19).replace('T',' ');
  return {v:{key,color:states[key][1]},cells:[label,value(r,a,refSource),value(s,b,source),
   diff.join(' / ')||'—',result,reason||'—',(device||'—')+' · '+time,drawing==null?'未识别':drawing==='OPEN'||drawing==='未识别'?drawing:drawing+' Ω']};
 }
 function openHistory(bytes){
   const record=MeasurementExcel.decode(bytes);
   const rows=record.entries.map(historicalRow);
   snapshot=null;
   display({...record,rows},record.stamp,true);
 }
 $('openRecord').onclick=async()=>{
  if(busy||dialog.open)return;
  try{
   const bytes=await window.__TAURI__.core.invoke('open_project',{report:true});
   if(!bytes?.byteLength||busy||dialog.open)return;
   openHistory(bytes);
  }catch(e){status('打开测量记录失败 · '+e)}
 };
 $('statsDismiss').onclick=()=>dialog.close();
 dialog.ondblclick=e=>{if(!e.target.closest('button'))dialog.close()};
 for(const event of ['keydown','pointerdown'])window.addEventListener(event,e=>{
  if(!dialog.open)return;
  if(event==='keydown')e.stopImmediatePropagation();
  if(sequenceUI.closeKey(e)){
   e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)dialog.close();
  }
 },true);
 dialog.oncontextmenu=e=>e.preventDefault();
 $('recordsFolder').onclick=async()=>{
  try{await window.__TAURI__.core.invoke('open_pcb_folder',{kind:'records'})}
  catch(e){$('statsHint').textContent='打开目录失败 · '+e}
 };
 $('statsSave').onclick=async()=>{
  const button=$('statsSave');button.disabled=true;
  const report=snapshot;
  try{
   const path=await pcbFiles.saveReport(MeasurementExcel.encode(report),report.time);
   if(snapshot===report)$('statsHint').textContent='已导出 · '+path;
   status('测量记录已导出 · '+path);
  }catch(e){$('statsHint').textContent='导出失败 · '+e}
  finally{button.disabled=false}
 };
 window.measureReport={assess,paint,show,updateLegend,openHistory};
 render();
})();
