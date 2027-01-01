'use strict';
(()=>{
 const {invoke,Channel}=window.__TAURI__.core;
 const panel=document.createElement('section');
 panel.id='meter';
 panel.innerHTML=`<div class="meterControls">
 <strong>AQM DSL</strong><select id="dslPort" aria-label="DSL 第二串口"></select>
 <button id="dslRefresh" title="刷新串口">刷新</button>
 <label>稳定 <input id="dslSeconds" type="number" min="0.5" max="30" step="0.1" value="2"> 秒</label>
 <button class="primary" id="dslStart">开始测量</button>
 <button id="dslSkip" hidden>跳过</button></div>
 <div id="dslLive" hidden><strong id="dslPoint"></strong><output id="dslValue"></output>
 <span id="dslState"></span><progress id="dslProgress" value="0" max="1"></progress></div>`;
 $('stage').before(panel);
 const port=$('dslPort'),seconds=$('dslSeconds'),start=$('dslStart'),state=$('dslState'),value=$('dslValue');
 let session=null,audio;
 seconds.value=localStorage.getItem('dsl.duration')||'2';
 const msg=t=>{state.textContent=t;$('dslLive').hidden=false};
 async function refresh(){
  if(session)return;
  try{
   const names=await invoke('dsl_ports'),prev=port.value||localStorage.getItem('dsl.port');
   port.replaceChildren(new Option(names.length?'选择 DSL 第二串口':'未发现 DSL 串口',''));
   for(const n of names)port.add(new Option(n.split('/').pop(),n));
   if(names.includes(prev))port.value=prev;
   else{
    const paired=names.filter(n=>n.endsWith('3')&&names.includes(n.slice(0,-1)+'1'));
    if(paired.length===1)port.value=paired[0];
   }
  }catch(e){msg(String(e))}
 }
 function beep(){
  if(!audio)return;
  const tone=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
  tone.frequency.value=1040;gain.gain.value=.16;gain.gain.exponentialRampToValueAtTime(.001,now+.16);
  tone.connect(gain).connect(audio.destination);tone.start();tone.stop(now+.17);
 }
 function controls(active){
  for(const el of [port,seconds,$('dslRefresh'),document.querySelector('header'),document.querySelector('aside'),document.querySelector('.identity'),$('points')])el.inert=active;
  start.textContent=active?'停止测量':'开始测量';$('dslSkip').hidden=!active;
  busy=active;
 }
 async function stop(text){
  session=null;start.disabled=true;msg(text);
  try{await invoke('dsl_stop')}catch(e){msg(String(e))}
  finally{controls(false);start.disabled=false}
 }
 function target(s){
  const p=s.queue[s.index];
  if(!p){stop('本轮结束 · 已记录 '+s.count+' 个，跳过 '+s.skipped+' 个');return}
  choosePoint(p);$('dslPoint').textContent=p.label+'  '+(s.index+1)+'/'+s.queue.length;
  value.textContent='—';$('dslProgress').value=0;msg('等待接触');
 }
 function receive(s,frame){
  if(session!==s)return;
  if(frame.error){stop(frame.error);return}
  const p=s.queue[s.index];
  if(!p||selected!==p.id||!points.includes(p)){stop('测点已变化，测量停止');return}
  const result=s.meter.feed(frame);
  if(result.next){
   s.index++;s.warned=false;target(s);return;
  }
  if(result.invalid||result.waiting){
   value.textContent=result.waiting?'OPEN':'—';$('dslProgress').value=0;
   s.warned=false;msg(result.waiting?'等待接触':'阻值不可用，未记录');return;
  }
  if(result.value){
   const v=result.value;
   value.textContent=(v.estimated?'≈ ':'')+v.ohm.toFixed(2)+' Ω · '+v.v.toFixed(4)+' V';
   $('dslProgress').value=result.elapsed/s.meter.duration;
   msg(result.warn?'读数不稳，请检查接触':'稳定 '+(result.elapsed/1000).toFixed(1)+' 秒');
   if(result.warn&&!s.warned){s.warned=true;beep();setTimeout(()=>{if(session===s&&!s.meter.locked)beep()},220)}
  }
  if(result.record){
   checkpoint();p.measurement=result.record;p.review_status='confirmed';s.count++;
   revision++;dirty=true;render();
   value.textContent=measurementText(p);$('dslProgress').value=1;
   msg('正在保存');
   const pending=window.drawingLibrary.commit();
   if(!pending){stop('本机存储未就绪，请导出工程备份');return}
   s.pending=true;
   pending.then(()=>{
    if(session!==s)return;
    s.pending=false;msg('已记录，请抬笔');beep();
    if(s.released){s.released=false;s.index++;s.warned=false;target(s)}
   }).catch(()=>{if(session===s)stop('本机保存失败，请导出工程备份')});
  }
 }
 $('dslSkip').onclick=()=>{
  const s=session;if(!s||s.pending||s.meter.locked)return;
  if(!s.open){msg('请先抬笔，显示 OPEN 后再跳过');return}
  s.index++;s.skipped++;s.warned=false;target(s);
 };
 start.onclick=async()=>{
  if(session){await stop('测量已停止');return}
  if(busy)return;
  if(!points.length){msg('请先打开图纸并识别焊盘');return}
  if(!port.value){msg('请连接 AQM 并选择 DSL 第二串口');return}
  if(!seconds.checkValidity()||!seconds.value){msg('稳定时间范围为 0.5 至 30 秒');return}
  const first=points.find(p=>p.id===selected);
  const scope=first?.group?points.filter(p=>p.group===first.group).sort((a,b)=>a.group_order-b.group_order):points;
  const queue=scope.slice(first?scope.indexOf(first):0).filter(p=>p===first||!p.measurement);
  if(!queue.length){msg('已全部测量，选择焊盘可复测');return}
  if(!audio){try{audio=new AudioContext()}catch{}}
  audio?.resume().catch(()=>status('提示音不可用，请查看测量状态'));
  start.disabled=true;busy=true;
  try{
   if(first?.measurement&&!await invoke('ask_discard',{message:'复测 '+first.label+' 将更新该点的阻值，继续吗？'})){busy=false;return}
   const s={meter:new DSLMeter.Meter(Number(seconds.value)),queue,index:0,count:0,skipped:0};
   localStorage.setItem('dsl.duration',seconds.value);localStorage.setItem('dsl.port',port.value);
   session=s;gesture=null;setMode('select');controls(true);target(s);msg('等待 DSL 数据');
   const stream=new Channel();
   stream.onmessage=frame=>{
    if(session!==s)return;
    s.open=frame.raw==='OPEN';
    if(s.pending&&!frame.error){
     if(!s.released&&s.meter.feed(frame).next)s.released=true;
     return;
    }
    try{receive(s,frame)}catch(e){stop(String(e))}
   };
   s.stream=stream;
   await invoke('dsl_start',{port:port.value,stream});
  }catch(e){await stop(String(e))}
  finally{start.disabled=false}
 };
 $('dslRefresh').onclick=refresh;
 refresh();
})();
