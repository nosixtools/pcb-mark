'use strict';
// Render directly from original image coordinates. Never pan, resize or mutate the live canvas.
function wholeDrawing(time){
 const compare=comparison.active(),W=image.width,H=image.height;
 const format=m=>!m?'—':m.status==='open'?'OPEN':[
  Number.isFinite(m.resistance_ohm)?(m.resistance_source==='estimated'?'≈':'')+Number(m.resistance_ohm.toFixed(3))+' Ω':'',
  Number.isFinite(m.voltage_v)?Number((m.voltage_v*1000).toFixed(3))+' mV':''
 ].filter(Boolean).join(' · ')||'—';
 const items=points.map((p,i)=>{
  const ref=referenceReading(p),actual=compare?comparison.result(p):ref;
  const state=compare?measureReport.assess(p):ref?.status==='open'?{color:'#b46900',label:'OPEN'}:
   ref?{color:'#08865d',label:['image','drawing'].includes(ref.capture_mode)?'图中值':'已测'}:{color:'#287de0',label:'未测'};
  return {p,i,ref,actual,state};
 });
 const stamp=time.toLocaleString('sv-SE',{hour12:false});
 const fields=['brand','model','board','location'].map(k=>projectMeta?.[k]||'—').join(' / ');
 const cfg=sequenceUI.prefs();
 const header=172,margin=44;
 // Budget for source raster, labels and a full point index, including dense arrays.
 let k=Math.min(6,Math.max(2,3600/Math.max(W,H)),10000/Math.max(W,H),Math.sqrt(36000000/(W*H)));
 let width,height,cols,n,tableTop,font=22,step;
 for(;;){
  width=Math.max(2400,Math.ceil(W*k)+margin*2);
  cols=Math.max(1,Math.floor((width-margin*2)/((compare?63:39)*font)));
  n=Math.ceil(items.length/cols);step=Math.ceil(font*1.65);
  tableTop=header+Math.ceil(H*k)+margin;
  height=tableTop+(n?step*(n+2):0)+margin;
  if(height<15500&&width*height<=52000000)break;
  if(font>13){font--;continue}
  if(width<6000&&n*step>9000){
   // A wider table allows additional columns on portrait boards.
   width=6000;cols=Math.floor((width-margin*2)/((compare?63:39)*font));
   n=Math.ceil(items.length/cols);height=tableTop+step*(n+2)+margin;
   if(height<15500&&width*height<=52000000)break;
  }
  if(k<.4)throw Error('图纸过大，无法生成完整测点表');
  k*=.84;
 }
 const c=document.createElement('canvas');c.width=width;c.height=height;
 const pen=c.getContext('2d',{alpha:false});
 if(!pen)throw Error('内存不足，无法生成整图');
 const face=(size,bold=false)=>pen.font=(bold?'600 ':'')+size+'px "Microsoft YaHei",sans-serif';
 function text(t,x,y,limit,color='#183350'){
  pen.fillStyle=color;pen.fillText(t,x,y,limit);
 }
 pen.fillStyle='#fff';pen.fillRect(0,0,width,height);
 pen.textBaseline='middle';face(39,true);
 text('HileuPCBMarker   /   '+(compare?'整板测量对比':'完整图纸'),margin,43,width-700);
 face(25);text(stamp,width-384,43,340);
 text(fields+'    ·    '+name,margin,91,width-2*margin);
 const legend=compare?'绿色 正常     红色 异常     橙色 无可比值     蓝色 未测     灰色 标准 OPEN     ·     阻值 ±'+cfg.percent+'%（0 Ω 时 ±'+cfg.zero+' Ω）   压降 ±'+cfg.mv+' mV':
 '绿色 已测或图中值     橙色 OPEN     蓝色 未测     ·     图中序号对应下方测点表';
 text('共 '+items.length+' 点     '+legend,margin,135,width-2*margin,'#47607a');
 const left=(width-W*k)/2;
 pen.imageSmoothingEnabled=true;pen.imageSmoothingQuality='high';
 pen.drawImage(image,left,header,W*k,H*k);
 const occupied=new Set(),unit=12;
 function reserve(x,y,w,h,force=false){
  if(!force&&(x<0||y<header||x+w>width||y+h>tableTop))return false;
  const cells=[];
  for(let i=Math.floor(x/unit);i<=Math.floor((x+w)/unit);i++)for(let j=Math.floor(y/unit);j<=Math.floor((y+h)/unit);j++){
   const id=j*2000+i;if(!force&&occupied.has(id))return false;cells.push(id);
  }
  for(const id of cells)occupied.add(id);return true;
 }
 for(const a of items){
  const {p}=a;a.x=left+p.x*W*k;a.y=header+p.y*H*k;
  reserve(a.x-7,a.y-7,14,14,true);
 }
 for(const {x,y,state,actual,i} of [...items].sort((a,b)=>Number(b.state.key==='fail')-Number(a.state.key==='fail'))){
  pen.beginPath();pen.arc(x,y,7,0,Math.PI*2);pen.fillStyle=state.color;pen.fill();
  pen.lineWidth=2;pen.strokeStyle='white';pen.stroke();
  face(20,true);
  const num=String(i+1);
  for(const caption of actual?[num+'  '+format(actual),num]:[num]){
   const w=Math.ceil(pen.measureText(caption).width)+16;
   let placed=false;
   for(const [dx,dy] of [[-w/2,23],[-w/2,-54],[23,-15],[-w-23,-15]]){
    if(!reserve(x+dx,y+dy,w,31))continue;
    pen.fillStyle=state.color;pen.fillRect(x+dx,y+dy,w,31);
    text(caption,x+dx+8,y+dy+16,w-14,'white');placed=true;break;
   }
   if(placed)break;
  }
 }
 const colW=(width-2*margin)/cols;
 const ratios=compare?[.06,.125,.13,.205,.205,.275]:[.1,.2,.2,.32,.18];
 function line(col,row,values,color){
  let x=margin+col*colW;const y=tableTop+row*step;
  pen.fillStyle=row===0?'#183350':row%2?'#edf4fa':'#fff';pen.fillRect(x,y,colW-10,step);
  face(font,!row);
  values.forEach((v,j)=>{
   const span=(colW-10)*ratios[j];
   text(v,x+6,y+step/2,span-12,!row?'#fff':j===values.length-1?color:'#183350');x+=span;
  });
 }
 for(let col=0;col<cols&&col*n<items.length;col++){
  line(col,0,compare?['序号','测点','图纸阻值','标准值','实测值','结果 / 异常原因']:['序号','测点','图纸阻值','标准值','来源 / 状态']);
  items.slice(col*n,(col+1)*n).forEach(({p,i,ref,actual,state},j)=>{
   const values=[String(i+1),pointLabel(p)||'—',drawingOhmsText(p),format(ref)];
   if(compare)values.push(format(actual),state.reason||state.label);
   else values.push(ref?.capture_mode==='image'?'图中值':ref?.device||state.label);
   line(col,j+1,values,state.color);
  });
 }
 return c;
}
