'use strict';
(()=>{
 const {invoke,Channel}=window.__TAURI__.core;
 const panel=document.createElement('section');
 panel.id='meter';
 panel.innerHTML=`<div class="meterControls">
 <select id="dslDevice" aria-label="测量设备"><option value="aqm">AQM DSL</option><option value="mini">独立 DSL 模块</option><option value="scn">SCN</option></select><select id="dslPort" aria-label="DSL 第二串口"></select>
 <button id="dslRefresh" title="刷新串口">刷新</button>
 <label>稳定 <input id="dslSeconds" type="number" min="0.1" max="30" step="0.1" value="0.5"> 秒</label>
 <button class="primary" id="dslStart">开始测量</button>
 <button id="skipPreview" hidden>跳过预览</button><button id="dslSkip" hidden>跳过并记为 OPEN</button></div>
 <div id="dslLive" hidden><strong id="dslPoint"></strong><output id="dslValue"></output>
 <span id="dslState"></span><progress id="dslProgress" value="0" max="1"></progress></div>`;
 $('stage').before(panel);
 const port=$('dslPort'),seconds=$('dslSeconds'),start=$('dslStart'),state=$('dslState'),value=$('dslValue');
 let session=null,audio,stopping,scan=0;
 const device=$('dslDevice');
 const savedDevice=localStorage.getItem('dsl.device');
 device.value=['mini','scn'].includes(savedDevice)?savedDevice:'aqm';
 const portKey=()=>device.value==='scn'?'dsl.port.scn':device.value==='mini'?'dsl.port.mini':'dsl.port';
 device.onchange=()=>{
  localStorage.setItem('dsl.device',device.value);
  port.replaceChildren();$('dslLive').hidden=true;refresh();
 };
 port.onchange=()=>localStorage.setItem(portKey(),port.value);
 seconds.value=localStorage.getItem('dsl.duration.v2')||'0.5';
 seconds.addEventListener('input',()=>{
  if(!seconds.value||!seconds.checkValidity())return;
  localStorage.setItem('dsl.duration.v2',seconds.value);
  const s=session;
  if(!s)return;
  s.meter.setDuration(Number(seconds.value));
  if(s.closing||s.pending||s.awaitLift||s.meter.locked||!s.ready)return;
  receive(s,{adjust:true});
 });
 seconds.addEventListener('blur',()=>{
  if(!seconds.value||!seconds.checkValidity())seconds.value=localStorage.getItem('dsl.duration.v2')||'0.5';
 });
 const msg=t=>{state.textContent=t;$('dslLive').hidden=false};
 async function refresh(){
  if(session||busy)return;
  const request=++scan,mini=device.value==='mini';
  const hint=device.value==='scn'?'选择 SCN 串口':mini?'选择模块串口':'选择 DSL 第二串口';
  device.title=device.value==='scn'?'SCN · 115200 · 8N1 · 二极管压降':mini?'DSL MINI · 115200 · 8E1 · 主动轮询':'AQM DSL · 921600 · 8N1 · 只接收';
  port.setAttribute('aria-label',hint);
  try{
   const names=await invoke('dsl_ports');
   if(request!==scan||session||busy)return;
   const prev=port.value||localStorage.getItem(portKey());
   port.replaceChildren(new Option(names.length?hint:'未发现串口',''));
   for(const n of names)port.add(new Option(n.split('/').pop(),n));
   if(names.includes(prev))port.value=prev;
   else if(device.value==='aqm'){
    const paired=names.filter(n=>n.endsWith('3')&&names.includes(n.slice(0,-1)+'1'));
    if(paired.length===1)port.value=paired[0];
   }
  }catch(e){if(request===scan)msg(String(e))}
 }
 function beep(){
  if(!audio)return;
  const tone=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
  tone.frequency.value=1040;gain.gain.value=.16;gain.gain.exponentialRampToValueAtTime(.001,now+.16);
  tone.connect(gain).connect(audio.destination);tone.start();tone.stop(now+.17);
 }
 function controls(active){
  device.disabled=port.disabled=active;
  for(const el of [port,$('dslRefresh'),document.querySelector('header'),document.querySelector('aside')])el.inert=active;
  start.textContent=active?'停止测量':'开始测量';$('dslSkip').hidden=!active;
  busy=active;document.body.classList.toggle('measuring',active);window.bench?.render();
 }
 async function stop(text){
  window.sequenceUI?.cancel();session=null;start.disabled=true;msg(text);
  try{stopping=invoke('dsl_stop');await stopping}catch(e){msg(String(e))}
  finally{stopping=null;start.disabled=false;controls(false)}
 }
 // A point clicked mid-run temporarily takes over. Only resume after a stable OPEN.
 function measured(s,p){return s.compare?s.compare.result(p):referenceReading(p)}
 function advance(s){
  window.sequenceUI?.cancel();
  if(s.interrupt){
   s.queue=s.resume.queue;s.index=s.resume.index;s.interrupt=false;s.resume=null;
   while(s.index<s.queue.length&&measured(s,s.queue[s.index]))s.index++;
  }else {s.index++;while(s.index<s.queue.length&&measured(s,s.queue[s.index]))s.index++}
  s.warned=false;target(s);
 }
 function arm(s,p){
  window.sequenceUI?.cancel();
  s.meter=new DSLMeter.Meter(s.meter.duration/1000,s.scn);
  s.meter.locked=true;
  s.awaitLift=true;s.warned=false;s.released=false;
  target(s);msg('已选 '+pointLabel(p)+' · 请抬笔，等待 OPEN');
 }
 window.acquisition={
  active:()=>!!session,
  async shutdown(){
   const s=session;
   if(!s){await stopping;return}
   s.closing=true;start.disabled=true;$('dslSkip').disabled=true;
   msg('正在结束测量…');
   await s.connecting?.catch(()=>{});
   try{await s.pending}
   finally{
    if(session===s)await stop('测量已停止');
    else await stopping;
   }
  },
  pick(p){
   const s=session;
   if(!s||s.previewing||!points.includes(p))return;
   if(s.compare&&!s.compare.allowed(p)){msg('该点不在选区或标准为 OPEN，已跳过');return}
   if(s.pending||start.disabled){status('正在保存或连接，请稍候');return}
   if(!s.interrupt&&!s.single){
    s.resume={queue:s.queue,index:s.index+(s.meter.locked&&!s.awaitLift?1:0)};
    s.interrupt=true;
   }
   s.queue=[p];s.index=0;arm(s,p);
  },
  single(){if(!busy)begin(true)}
 };
 function target(s){
  $('dslSkip').disabled=!s.ready;
  const p=s.queue[s.index];
  if(!p){stop('本轮结束 · 已记录 '+s.count+(s.compare?' 个，跳过 ':' 个，其中手动 OPEN ')+s.skipped+' 个').then(()=>{if(s.compare&&!s.closing)window.measureReport?.show()});return}
  choosePoint(p);window.sequenceUI?.progress(s.index+1,s.queue.length);$('dslPoint').textContent=pointLabel(p)+(s.single||s.interrupt?' · 单点测量':'  '+(s.index+1)+'/'+s.queue.length);
  value.textContent='—';$('dslProgress').value=0;msg('等待接触');
 }
 function receive(s,frame){
  if(session!==s)return;
  if(frame.error){stop(frame.error);return}
  const p=s.queue[s.index];
  if(!p||selected!==p.id||!points.includes(p)){stop('测点已变化，测量停止');return}
  const result=frame.manualOpen?{record:{
   device:'AQM DSL',status:'open',resistance_ohm:null,resistance_source:'manual',
   sample_count:0,captured_at:new Date().toISOString(),capture_mode:'manual'
  }}:frame.adjust?s.meter.reconsider():s.meter.feed(frame);
  if(result.next){
   if(s.awaitLift){s.awaitLift=false;msg('请接触 '+pointLabel(p));return}
   advance(s);return;
  }
  if(result.idle){
   if(frame.invalidStream){
    msg('串口有数据但未解析出测量帧，请核对所选端口');return;
   }
   if(s.awaitLift){
    s.awaitLift=false;s.meter=new DSLMeter.Meter(s.meter.duration/1000,s.scn);
   }
   if(s.meter.locked){msg('已记录 · 等待抬笔信号');return}
   value.textContent='—';$('dslProgress').value=0;
   msg(port.value+' 已连接 · 等待表笔接触');return;
  }
  if(result.invalid||result.waiting){
   value.textContent=result.waiting?'OPEN':'—';$('dslProgress').value=(result.elapsed||0)/s.meter.duration;
   s.warned=false;
   if((s.mini||s.scn)&&result.waiting){$('dslProgress').value=0;msg('OPEN · 等待接触或点击跳过');return}
   if(s.compare&&result.waiting){$('dslProgress').value=0;msg('未测量 · 请重新接触或按空格跳过');return}
   msg(result.waiting?(result.elapsed!=null?'开路确认中':'等待下一次接触'):'读数不可用，未记录');return;
  }
  if(result.value){
   const v=result.value;
   value.textContent=s.scn?'— · '+v.v.toFixed(4)+' V':(v.estimated?'≈ ':'')+v.ohm.toFixed(2)+' Ω · '+v.v.toFixed(4)+' V';
   $('dslProgress').value=result.elapsed/s.meter.duration;
   msg(result.warn?'读数不稳，请检查接触':'稳定 '+(result.elapsed/1000).toFixed(1)+' 秒');
   if(result.warn&&!s.warned){s.warned=true;beep();setTimeout(()=>{if(session===s&&!s.meter.locked)beep()},220)}
  }
  // The standalone probe replies OPEN even while parked. Only a manual skip
  // should write OPEN to a reference point. Locked readings still use lift events.
  if((s.mini||s.scn)&&!frame.manualOpen&&result.record?.status==='open'){
   value.textContent='OPEN';$('dslProgress').value=0;msg('等待接触或点击跳过');return;
  }
  if(s.compare&&result.record?.status==='open'){
   value.textContent='OPEN';$('dslProgress').value=0;
   msg('未测量 · 请重新接触或按空格跳过');return;
  }
  if(result.record){
   if(s.scn){result.record.device='SCN';result.record.resistance_ohm=null}
   if(s.mini)result.record.device='DSL MINI';
   $('dslSkip').disabled=true;
   if(frame.manualOpen){
    const needLift=s.awaitLift||s.meter.samples.length>0;
    const suppressOpen=s.meter.ignoreOpen||s.meter.openStart!=null;
    s.meter=new DSLMeter.Meter(s.meter.duration/1000,s.scn);
    s.meter.ignoreOpen=suppressOpen;
    s.awaitLift=s.meter.locked=needLift;
   }
   const old=s.compare?s.compare.result(p):p.measurement,legacy=p.voltage_measurement,review=p.review_status;
   function rollback(){
    if(s.compare)s.compare.set(p,old);
    else{
     if(old)p.measurement=old;else delete p.measurement;
     if(legacy)p.voltage_measurement=legacy;
     p.review_status=review;undo.pop();revision++;dirty=true;
    }
    render();
    value.textContent=readingText(measured(s,p))||'—';$('dslProgress').value=0;
    stop('保存失败，已恢复原值，请检查本机存储');
   }
   if(s.compare)s.compare.set(p,result.record);
   else{checkpoint();p.measurement=result.record;delete p.voltage_measurement;p.review_status='confirmed';revision++;dirty=true}
   s.count++;render();
   value.textContent=readingText(measured(s,p));$('dslProgress').value=1;
   msg('正在保存');
   let pending;try{pending=s.compare?s.compare.commit():window.drawingLibrary.commit()}catch{return rollback()}
   if(!pending)return rollback();
   s.pending=pending;start.disabled=true;
   pending.then(()=>{
    if(session!==s||s.closing)return;
    s.pending=false;start.disabled=false;msg('已记录，请抬笔');beep();
    if(s.error){stop(s.error);return}
    if(frame.manualOpen)s.skipped++;
    if(s.single){
     const complete=s.compare&&s.compare.scope().every(q=>!s.compare.allowed(q)||s.compare.result(q));
     stop('单点已保存 · '+pointLabel(p)+'  '+readingText(measured(s,p))).then(()=>{if(complete&&!s.closing)window.measureReport?.show()});return
    }
    if(s.compare&&!s.interrupt&&s.index===s.queue.length-1){advance(s);return}
    if(result.record.status==='open'||s.released){
     if(s.released)s.awaitLift=false;
     s.released=false;advance(s);
     if(session===s&&s.awaitLift)msg('已记 OPEN · 请抬笔再测下一点');
    }
   },rollback);
  }
 }
 $('dslSkip').onclick=e=>{
  const s=session;
  if(!s?.ready||s.pending||start.disabled||e.detail>1||(s.meter.locked&&!s.awaitLift))return;
  if(!s.compare){receive(s,{manualOpen:true});return}
  const p=s.queue[s.index];
  if(!p||selected!==p.id)return;
  s.skipped++;
  if(s.single){stop(pointLabel(p)+(s.compare.result(p)?' · 已取消复测，保留原值':' · 已跳过，未测量'));return}
  if(s.interrupt&&s.resume.queue[s.resume.index]===p)s.resume.index++;
  const needLift=s.awaitLift||s.meter.samples.length>0;
  s.meter=new DSLMeter.Meter(s.meter.duration/1000,s.scn);
  s.meter.ignoreOpen=true;
  s.awaitLift=s.meter.locked=needLift;
  advance(s);
  if(session===s)msg(needLift?'已跳过 · 请抬笔再测下一点':'已跳过 · 等待下一点');

 };
 function hotkey(e){
  if(!session||e.isComposing)return;
  if(!sequenceUI.matches(e,!!session.compare))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!e.repeat)$('dslSkip').click();
 }
 window.addEventListener('keydown',hotkey,true);
 window.addEventListener('pointerdown',hotkey,true);
 start.onclick=()=>begin(false);
 async function begin(single){
  if(session){await stop('测量已停止');return}
  if(busy)return;
  if(!points.length){msg('请先打开图纸并识别焊盘');return}
  if(!port.value){msg(device.value==='scn'?'请选择 SCN 串口':device.value==='mini'?'请选择独立 DSL 模块对应的串口':'请连接 AQM 并选择 DSL 第二串口');return}
  if(!seconds.checkValidity()||!seconds.value){msg('稳定时间范围为 0.1 至 30 秒');return}
  const first=points.find(p=>p.id===selected);
  const compare=window.comparison?.active()?window.comparison:null;
  if(compare&&(!compare.ready()||single&&!compare.allowed(first))){msg('请先选择可测的标准点');return}
  const scope=compare?compare.scope():first?.group?points.filter(p=>p.group===first.group).sort((a,b)=>a.group_order-b.group_order):points;
  if(single&&!first)return;
  const at=first?Math.max(0,scope.indexOf(first)):0;
  const queue=single?[first]:[...scope.slice(at),...scope.slice(0,at)].filter(p=>compare?compare.allowed(p)&&!compare.result(p):!referenceReading(p));
  if(!queue.length){msg('已全部测量，选择焊盘可复测');return}
  if(!audio){try{audio=new AudioContext()}catch{}}
  audio?.resume().catch(()=>status('提示音不可用，请查看测量状态'));
  start.disabled=true;busy=true;
  let s;
  try{

   const scn=device.value==='scn';
   s={single,compare,scn,mini:device.value==='mini',meter:new DSLMeter.Meter(Number(seconds.value),scn),queue,index:0,count:0,skipped:0};
   localStorage.setItem('dsl.duration.v2',seconds.value);localStorage.setItem(portKey(),port.value);
   session=s;gesture=null;setMode('select');controls(true);target(s);
   if(!single&&queue.length>1){
    s.previewing=true;start.disabled=false;$('dslSkip').hidden=true;
    msg('预览结束后开始测量');
    await sequenceUI.preview(queue);
    if(session!==s||s.closing)return;
    s.previewing=false;start.disabled=true;$('dslSkip').hidden=false;
    target(s);
   }
   msg('正在打开 '+port.value+'…');
   const stream=new Channel();
   stream.onmessage=frame=>{
    if(session!==s||s.closing)return;
    s.received=true;
    if(frame.stage==='ready'){if(s.scn){s.ready=true;$('dslSkip').disabled=false}if(!s.pending)msg(port.value+' 已连接 · 等待表笔接触');return}
    if(s.pending){
     if(frame.error){s.error=frame.error;return}
     if(!s.released&&s.meter.locked&&s.meter.feed(frame).next)s.released=true;
     return;
    }
    try{receive(s,frame)}catch(e){stop(String(e))}
   };
   s.stream=stream;
   s.connecting=invoke('dsl_start',{port:port.value,mode:device.value,stream});
   await s.connecting;
   if(s.closing)return;
   if(!s.scn)s.ready=true;
   if(s.ready&&session===s&&!s.pending&&(!s.meter.locked||s.awaitLift))$('dslSkip').disabled=false;
   if(session===s&&!s.received)msg(port.value+(s.scn?' · 正在连接 SCN 二极管档…':s.mini?' · 正在连接独立 DSL 模块…':' 已连接 · 等待表笔接触'));
  }catch(e){await stop(String(e))}
  finally{if(session===s&&!s.pending&&!s.closing)start.disabled=false}
 };
 $('dslRefresh').onclick=refresh;
 refresh();
 setInterval(()=>{if(!document.hidden&&!port.value&&document.activeElement!==port)refresh()},4000);
})();
