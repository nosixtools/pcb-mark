'use strict';
// Binary stroke masks for the cyan labels in dark board maps. No external OCR service.
const MapReadings=(()=>{
 const glyphs={
  0:[248,216,396,396,774,774,774,774,774,774,396,396,216,248],
  1:[32,60,32,32,32,32,32,32,32,32,32,32,112,508],
  2:[248,460,388,268,268,384,192,64,32,16,8,268,390,510],
  3:[248,204,388,396,384,192,112,448,384,256,268,398,396,248],
  4:[192,192,224,240,208,216,204,196,194,1022,192,192,192,480],
  5:[508,4,4,4,4,244,460,388,256,260,268,390,396,248],
  6:[240,408,396,12,6,246,414,270,774,774,774,268,412,248],
  7:[1020,268,134,128,192,64,96,32,32,48,48,48,48,48],
  8:[248,396,260,262,268,412,120,236,388,262,774,262,396,248],
  9:[248,140,390,390,774,774,902,972,504,384,384,396,204,124],
  O:[0,248,412,268,774,774,774,774,774,774,774,268,476,248],
  L:[0,30,12,12,12,12,12,12,12,12,524,524,780,1022]
 };
 function scan(data,w,h){
  let cyan=0,gold=0;
  for(let i=0;i<data.length;i+=4){
   if(data[i+2]-data[i]>45&&data[i+1]>165&&data[i+2]>165)cyan++;
   if(data[i]>145&&data[i+1]>99&&data[i+2]<56)gold++;
   if(cyan>=10&&gold>=60)break;
  }
  if(cyan<10||gold<60)return [];
  const mask=new Uint8Array(w*h),ink=new Uint8Array(w*h),bands=[];
  // Keep coloured notes, silkscreen and bare copper out of the text layer.
  for(let i=0;i<mask.length;i++){
   const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
   if(g>161&&b>161&&Math.abs(g-b)<60){mask[i]=1;ink[i]=b-r>30?1:0}
   else if(r>145&&r>g&&g>99&&b<56)mask[i]=2;
   else if(r>72&&r<141&&Math.abs(r-g)<9&&Math.abs(g-b)<9||r<24&&g>100&&g<152&&Math.abs(g-b)<9)mask[i]=3;
  }
  for(let y=0;y<h;y++){
   let start=-1;
   for(let x=0;x<=w;x++){
    if(x<w&&mask[y*w+x]===1){if(start<0)start=x;continue}
    if(start<0)continue;
    if(bands.length>12000)return [];
    const width=x-start;
    if(width>=10&&width<=220){
     let b;
     for(let j=bands.length-1;j>=0&&bands[j].y>=y-100;j--){
      const a=bands[j];
      if(y-a.end<=4&&Math.abs(start-a.x)<=5&&Math.abs(a.right-x)<=5){b=a;break}
     }
     if(b){b.end=y;b.x=Math.min(b.x,start);b.right=Math.max(b.right,x)}
     else bands.push({x:start,y,end:y,right:x});
    }
    start=-1;
   }
  }
  const boxes=bands.filter(b=>b.end-b.y>=9&&b.end-b.y<96);
  if(!boxes.length)return [];
  const heights=boxes.map(b=>b.end-b.y+1).sort((a,b)=>a-b);
  const H=heights[heights.length>>1],s=H/20;
  function digit(x,y){
   const scores=[];
   for(const [ch,rows] of Object.entries(glyphs)){
    let hits=0,size=0;
    for(let j=0;j<14;j++)for(let i=0;i<10;i++){
     const expected=(rows[j]>>i)&1,seen=ink[Math.floor(y+(3.5+j)*s)*w+Math.floor(x+(i+.5)*s)]||0;
     hits+=expected&seen;size+=expected+seen;
    }
    scores.push([ch,2*hits/size]);
   }
   scores.sort((a,b)=>b[1]-a[1]);
   const [ch,score]=scores[0];
   return score>.77&&(ch==='O'||ch==='0'||score-scores[1][1]>.085)?ch:'?';
  }
  const labels=[];
  for(const b of boxes){
   const width=b.right-b.x,n=Math.round((width/s-2)/10);
   if(n<1||n>6||b.end-b.y+1>1.25*H)continue;
   let text='',pixels=0;
   for(let j=b.y;j<=b.end;j++)for(let x=b.x;x<b.right;x++)pixels+=ink[j*w+x];
   if(pixels<8*s*s)continue;
   if(Math.abs(width/s-2-n*10)<1.5&&b.end-b.y+1>=H*.95){
    for(let i=0;i<n;i++)text+=digit(b.x+s*(1+10*i),b.y);
   }
   if(text==='0L')text='OL';
   if(!/^(OL|[0-9]+)$/.test(text))text='';
   labels.push({x:b.x+width/2,y:b.y+1.23*H,box:[b.x,b.y,width,H],text});
  }
  if(!labels.some(l=>l.text))return [];
  // Find the actual pad, then associate the nearest label above it. Never
  // infer a measurement from pad colour or from a missing label.
  const pads=[],stack=[];
  for(let i=0;i<mask.length;i++){
   const type=mask[i];if(type<2)continue;
   let l=w,r=0,t=h,b=0,count=0;
   stack.push(i);mask[i]=0;
   while(stack.length){
    const k=stack.pop(),x=k%w,y=Math.floor(k/w);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++;
    for(const q of [k-w,k+w,x?k-1:-1,x<w-1?k+1:-1])if(mask[q]===type){stack.push(q);mask[q]=0}
   }
   const W=r-l+1,B=b-t+1;
   if(W<1.48*H||B<1.14*H||W>2.4*H||B>2.4*H||count<.36*B*W)continue;
   const x=(l+r)/2,y=b-(W-1)/2;
   if(y<0||y>=h)continue;
   const label=type===2&&labels.find(a=>Math.abs(a.x-x)<.52*H&&Math.abs(a.y-y)<.35*H);
   pads.push({x,y,d:W,box:label?.box,text:label?.text||''});
  }
  if(!pads.some(p=>p.text))return [];
  return pads;
 }
 return {scan};
})();
if(typeof module!=='undefined')module.exports=MapReadings;
else (()=>{
 $('again').insertAdjacentHTML('afterend','<button hidden id="mapReview">核对读数</button>');
 document.body.insertAdjacentHTML('beforeend',`<dialog id="mapDialog" aria-labelledby="mapTitle">
  <h2 id="mapTitle">核对图中读数</h2>
  <p id="mapCount"></p>
  <p>数字按阻值（Ω）导入，OL 记为 OPEN。可修改读数或清空跳过，已测点不会被覆盖。</p>
  <div id="mapList"></div><div class="mapEnd"><span id="mapError" role="alert"></span><button id="mapSkip">只保留测点</button><button id="mapApply" class="primary">保存图纸阻值</button></div>
 </dialog>`);
 // Older projects stored imported resistance in the physical reading slot.
 // Move only explicit image records, never device measurements or voltage-only data.
 function upgrade(p){
  const m=p.measurement;
  if(m?.capture_mode==='image'&&!Number.isFinite(m.voltage_v)&&(m.status==='open'||Number.isFinite(m.resistance_ohm))){
   p.drawingReading??=m;delete p.measurement;
  }
 }
 $('search').insertAdjacentHTML('afterend',`<label id="drawingSwitch"><input type="checkbox" id="showDrawingOhms" checked>显示图纸阻值</label>
 <div id="makeColumns"><span>测点</span><span>制作实测</span><span class="drawingCell">图纸阻值</span></div>`);
 $('compareColumns').insertAdjacentHTML('beforeend','<span class="drawingCell">图纸阻值</span>');
 document.body.insertAdjacentHTML('beforeend',`<dialog id="editDrawingOhms">
 <form id="drawingForm"><h2 id="drawingTitle"></h2><label>图纸阻值（Ω）<input id="drawingInput" maxlength="16" autocomplete="off" placeholder="未识别"></label>
 <p>可填数字或 OL。清空后显示未识别，实测值不变。</p>
 <p role="alert" id="drawingError"></p><div class="mapEnd"><button type="button" id="drawingCancel">取消</button><button class="primary" type="submit">保存</button></div></form></dialog>`);
 const toggle=$('showDrawingOhms');
 toggle.checked=localStorage.getItem('marker.drawingOhms')!=='off';
 const visibility=()=>document.body.classList.toggle('drawingVisible',toggle.checked);
 visibility();
 toggle.onchange=()=>{localStorage.setItem('marker.drawingOhms',toggle.checked?'on':'off');visibility()};
 const editor=$('editDrawingOhms'),field=$('drawingInput');
 $('drawingCancel').onclick=()=>editor.close();
 function edit(p){
  if(busy||comparison.active()||acquisition.active())return;
  if(viewing)$('viewDrawing').click();
  const old=p.drawingReading;
  $('drawingTitle').textContent=pointLabel(p)+' · 编辑图纸阻值';
  field.value=old?.status==='open'?'OL':old?.resistance_ohm??'';
  $('drawingError').textContent='';
  $('drawingForm').onsubmit=e=>{
   e.preventDefault();
   if(!points.includes(p)||busy||comparison.active())return;
   const value=field.value.trim().toUpperCase(),open=/^(OL|OPEN)$/.test(value);
   if(value&&!open&&!/^\d+(\.\d+)?$/.test(value)){
    $('drawingError').textContent='请输入非负阻值或 OL';field.focus();return;
   }
   const scroll=$('points').scrollTop;
   checkpoint();
   if(value){
    p.drawingReading={device:'手填图纸',capture_mode:'drawing',status:open?'open':'measured',
     resistance_ohm:open?null:Number(value),resistance_source:'manual',captured_at:new Date().toISOString()};
    p.review_status='confirmed';
   }else delete p.drawingReading;
   editor.close();changed();$('points').scrollTop=scroll;
   status('图纸阻值已更新，实测记录保留');
  };
  editor.showModal();field.select();
 }
 const filter=bench.filter;
 bench.filter=()=>{
  filter();
  const compare=comparison.active(),byId=new Map(points.map(p=>[p.id,p]));
  for(const button of $('points').children){
   const p=byId.get(button.dataset.pointId);if(!p)continue;
   const cell=document.createElement('span');
   cell.className='drawingCell';cell.textContent=drawingOhmsText(p);
   if(!p.drawingReading)cell.classList.add('unread');
   if(!compare){
    const label=document.createElement('span'),value=document.createElement('span');
    label.textContent=pointLabel(p)+(p.side?' · '+(p.side==='T'?'正面':'反面'):'')+
      (p.source==='manual'?' · 手动':'')+(p.review_reasons?.length?' · 复核':'');
    const actual=latestReading(p.measurement,p.voltage_measurement);
    value.textContent=!actual?'—':actual.status==='open'?'OPEN':readingParts(actual).filter(v=>v!=='—').join(' · ')||'—';
    button.replaceChildren(label,value);
    {
     cell.title='点击编辑图纸阻值';cell.setAttribute('role','button');cell.tabIndex=0;
     cell.onclick=e=>{if(!acquisition.active()){e.stopPropagation();edit(p)}};
     cell.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();edit(p)}};
    }
    button.append(cell);
   }else button.insertBefore(cell,button.querySelector('.rowFault'));
  }
 };
 const available=()=>points.filter(p=>p.mapReading&&!p.drawingReading);
 const previous=bench.render;
 bench.render=()=>{
  points.forEach(upgrade);previous();
  $('mapReview').hidden=comparison.active()||!points.some(p=>p.mapReading&&!p.drawingReading);
 };
 function review(){
  if(!image||busy||comparison.active()||viewing||$('mapDialog').open)return;
  const ps=available();
  if(!ps.length)return;
  const rows=[],list=$('mapList');
  list.replaceChildren();$('mapError').textContent='';
  const found=ps.filter(p=>p.mapReading.text).length;
  $('mapCount').textContent='已匹配 '+found+' 个读数 · '+(ps.length-found)+' 个留空。仅识别白底青字，被备注遮住的焊点可能漏识别。';
  for(const p of ps){
   const {box:[x,y,w,h],text}=p.mapReading;
   const row=document.createElement('label'),crop=document.createElement('canvas'),input=document.createElement('input');
   crop.width=168;crop.height=80;
   const pen=crop.getContext('2d');pen.imageSmoothingEnabled=false;
   pen.drawImage(image,x-2*h+w/2,y-h*.1,4*h,h*2,4,0,160,80);
   input.value=text;input.placeholder='待核对';input.maxLength=14;
   if(!text)row.className='mapUnclear';
   row.append(document.createTextNode(pointLabel(p)),crop,input);
   list.append(row);rows.push({p,input});
  }
  $('mapApply').onclick=()=>{
   const changes=[];
   for(const {p,input} of rows){
    const value=input.value.trim().toUpperCase();
    if(!value||p.drawingReading||!points.includes(p))continue;
    const open=value==='OL'||value==='OPEN';
    if(!open&&!/^\d+(\.\d+)?$/.test(value)){
     $('mapError').textContent='请输入数字或 OL';input.focus();return;
    }
    changes.push([p,{device:'图纸识别',capture_mode:'image',status:open?'open':'measured',
     resistance_source:'image',resistance_ohm:open?null:Number(value),
     captured_at:new Date().toISOString()}]);
   }
   if(changes.length){
    checkpoint();
    for(const [p,m] of changes){p.drawingReading=m;p.review_status='confirmed'}
    changed();status('已写入 '+changes.length+' 个图纸阻值，可撤销');
   }
   $('mapDialog').close();
  };
  $('mapDialog').showModal();list.scrollTop=0;
 }
 $('mapReview').onclick=()=>{if(viewing&&!comparison.active())$('viewDrawing').click();review()};
 $('mapSkip').onclick=()=>$('mapDialog').close();
 const detect=$('detect').onclick;
 $('detect').onclick=async()=>{
  const before=revision;
  await detect();
  if(before!==revision&&available().length){render();review()}
 };
})();
