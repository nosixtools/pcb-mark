'use strict';
(()=>{
 const defaults={code:'Space',mods:''};
 let binding=defaults;
 try{
  const b=JSON.parse(localStorage.getItem('marker.openKey'));
  if(b?.code&&typeof b.mods==='string')binding=b;
 }catch{}
 const rows=()=>localStorage.getItem('marker.order')!=='near';
 const mouse=['','中键','右键','侧键 1','侧键 2'];
 const mods=e=>[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'⌘'].filter(Boolean).join('+');
 const name=b=>(b.mods?b.mods+'+':'')+(b.code==='Space'?'空格':b.code.startsWith('Mouse')?mouse[Number(b.code.slice(5))]:b.code.replace(/^(Key|Digit)/,''));
 const shortcut=()=>name(binding);
 $('manage').insertAdjacentHTML('beforebegin','<button id="markerSettings" title="设置" aria-label="设置"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg></button>');
 document.body.insertAdjacentHTML('beforeend','<dialog id="markerPrefs" aria-labelledby="prefsTitle"><h2 id="prefsTitle">测量设置</h2><label for="orderPref">新测点编号顺序</label><select id="orderPref"><option value="rows">从左到右，逐行向下</option><option value="near">就近测量，封装沿边编号</option></select><p>不改变已保存图纸的编号和板图原始管脚号。</p><label for="bindOpen">图纸制作 · 标记 OPEN</label><button id="bindOpen"></button><p id="bindingHint"></p><button id="resetOpen">恢复空格键</button><div class="prefActions"><button id="cancelPrefs">取消</button><button id="savePrefs" class="primary">完成</button></div></dialog>');
 const dialog=$('markerPrefs'),record=$('bindOpen');
 const base={screen:{code:'KeyX',mods:'Ctrl+Shift'},mv:50,percent:10,zero:2,close:{code:'Escape',mods:''}};
 let prefs={...base};
 try{
  const stored=JSON.parse(localStorage.getItem('marker.measure'));
  for(const k of Object.keys(base))if(stored?.[k]!=null)prefs[k]=stored[k];
 }catch{}
 const keys={open:record};
 $('resetOpen').insertAdjacentHTML('afterend',`
 <h3>截屏</h3><button id="bindScreen"></button><button id="resetScreen">恢复默认</button>
 <p id="screenHelp">Windows 制作页支持全局截屏，使用功能键或 Ctrl / Alt 加字母或数字。截屏时自动隐藏窗口，结束后恢复。</p>
 <h3>测量对比</h3><div class="settingsGrid">
 <label>压降容差 ± mV<input id="tolMv" type="number" min="0" max="100000" step="any" required></label>
 <label>阻值容差 ± %<input id="tolPercent" type="number" min="0" max="10000" step="any" required></label>
 <label>标准为 0 Ω 时 ± Ω<input id="tolZero" type="number" min="0" max="1000000" step="any" required></label>
 <div><label for="bindClose">关闭统计表</label><button id="bindClose"></button></div></div>
 <p id="prefError" role="alert"></p>`);
 keys.screen=$('bindScreen');
 $('resetScreen').onclick=()=>{draft.screen=base.screen;showKey()};
 keys.close=$('bindClose');
 let draft,listening='';
 function showKey(){
  listening='';
  for(const k in keys)keys[k].textContent=name(draft[k])+' · 修改';
  $('bindingHint').textContent='读数稳定后自动保存。此按键仅用于制作时标记 OPEN，支持键盘、脚踏映射键、鼠标中键、右键和侧键。对比时用空格跳过。';
  $('prefError').textContent='';
 }
 $('markerSettings').onclick=()=>{
  if(busy)return;
  draft={...prefs,open:binding};$('orderPref').value=rows()?'rows':'near';
  $('tolMv').value=prefs.mv;$('tolPercent').value=prefs.percent;$('tolZero').value=prefs.zero;
  showKey();dialog.showModal();
 };
 for(const k in keys){
  keys[k].onclick=()=>{
   showKey();listening=k;keys[k].textContent='等待按键…';
   $('bindingHint').textContent=k==='screen'?'请按功能键或组合键，Esc 取消录入。':'请按快捷键或在按钮上按鼠标键，Esc 取消录入。';
  };
  keys[k].addEventListener('pointerdown',capture);
 }
 $('resetOpen').onclick=()=>{draft.open=defaults;showKey()};
 $('cancelPrefs').onclick=()=>dialog.close();
 $('savePrefs').onclick=async()=>{
  if(['Ctrl+S','Ctrl+V','Ctrl+Z','Ctrl+Y','Ctrl+O','Ctrl+P','Ctrl+A','Ctrl+C','Ctrl+X','Alt+F4'].includes(name(draft.screen))||!screenArgs(draft.screen)||[draft.open,draft.close].some(b=>name(b)===name(draft.screen))){
   $('prefError').textContent='请使用未冲突的 F1–F24，或 Ctrl / Alt 加字母或数字';return;
  }
  for(const id of ['tolMv','tolPercent','tolZero'])if(!$(id).reportValidity())return;
  try{await register(draft.screen)}
  catch(err){$('prefError').textContent=String(err);return}
  binding=draft.open;localStorage.setItem('marker.openKey',JSON.stringify(binding));
  prefs={screen:draft.screen,close:draft.close,
   mv:Number($('tolMv').value),percent:Number($('tolPercent').value),zero:Number($('tolZero').value)};
  localStorage.setItem('marker.measure',JSON.stringify(prefs));
  localStorage.setItem('marker.order',$('orderPref').value);
  dialog.close();screenHint();render();
 };
 dialog.onclose=()=>{listening=''};
 function capture(e){
  if(!dialog.open)return;
  if(!listening){e.stopImmediatePropagation();return}
  const pointer=e.type==='pointerdown';
  if(pointer&&(listening==='screen'||!e.button||!mouse[e.button]))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.key==='Escape'){if(listening==='close')draft.close=base.close;showKey();return}
  if(!pointer&&(e.repeat||!e.code||/^(Control|Alt|Shift|Meta|Tab|Unidentified)/.test(e.code)))return;
  draft[listening]={code:pointer?'Mouse'+e.button:e.code,mods:mods(e)};showKey();
 }
 window.addEventListener('keydown',capture,true);
 const hitKey=(e,b)=>b.code===(e.type==='pointerdown'?'Mouse'+e.button:e.code)&&b.mods===mods(e);
 function screenArgs(b){
  if(!b?.code||typeof b.mods!=='string'||b.mods.includes('⌘'))return null;
  const mods=(b.mods.includes('Alt')?1:0)|(b.mods.includes('Ctrl')?2:0)|(b.mods.includes('Shift')?4:0);
  if(/^F([1-9]|1\d|2[0-4])$/.test(b.code))return {key:111+Number(b.code.slice(1)),mods};
  return mods&3&&/^(Key[A-Z]|Digit\d)$/.test(b.code)?{key:b.code.at(-1).charCodeAt(0),mods}:null;
 }
 if(!screenArgs(prefs.screen))prefs.screen=base.screen;
 const nativeEvents=window.__TAURI__?.event;
 let globalKey=false;
 function fire(){
  if(busy||document.querySelector('dialog[open]')||comparison.active()||window.acquisition.active())return;
  $('captureScreen').click();
 }
 const listeningReady=nativeEvents?.listen('capture-key',({payload})=>{
  const {key,mods}=screenArgs(prefs.screen);
  if(payload[0]===key&&payload[1]===mods)fire();
 });
 async function register(b){
  if(!listeningReady)return;
  await listeningReady;
  globalKey=await window.__TAURI__.core.invoke('set_capture_key',screenArgs(b));
 }
 function screenHint(){
  const title=name(prefs.screen)+' 截屏'+(globalKey?'':'（窗口内）');
  $('captureScreen').title=title;
  if(!document.body.classList.contains('comparing')&&$('empty').querySelector('small'))
   $('empty').querySelector('small').textContent='导入图纸 · Ctrl + V 粘贴 · '+title;
 }
 register(prefs.screen).then(screenHint).catch(err=>{screenHint();$('screenHelp').textContent=String(err)+'，当前仅窗口内可用';status(String(err))});
 window.addEventListener('keydown',e=>{
  if(globalKey||dialog.open||!hitKey(e,prefs.screen))return;
  e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)fire();
 },true);
 function matches(e,compare){
  if(dialog.open||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return false;
  return hitKey(e,compare?defaults:binding);
 }
 for(const event of ['contextmenu','auxclick','mousedown','mouseup']){
  window.addEventListener(event,e=>{
   if(dialog.open&&Object.values(keys).includes(e.target)||window.acquisition.active()&&
    !comparison.active()&&binding.code==='Mouse'+e.button)e.preventDefault();
  },true);
 }
 $('pinTitle').insertAdjacentHTML('afterend','<span id="pointOrdinal" hidden></span>');
 const badge=$('pointOrdinal');
 let queue=null,frame=0,cutoff=0,flashImage,timer,liveCount='';
 function progress(i,n){liveCount=i+' / '+n;badge.hidden=false;badge.textContent=liveCount}
 function panel(p,scope){
  const live=window.acquisition.active();
  if(!live)liveCount='';
  const index=scope.indexOf(p);
  badge.hidden=!p;
  badge.textContent=liveCount||(index>=0?(index+1)+' / '+scope.length:'');
  $('dslSkip').title=comparison.active()?'空格跳过，保持未测量':shortcut()+' 标记 OPEN';
 }
 const flashing=()=>flashImage===image&&performance.now()<cutoff;
 function endFlash(){clearTimeout(timer);cutoff=0;flashImage=null;draw()}
 function flash(){
  if(!points.length||$('labels').checked)return;
  clearTimeout(timer);flashImage=image;cutoff=performance.now()+3000;draw();timer=setTimeout(endFlash,3000);
 }
 $('labels').addEventListener('change',endFlash);
 function cancel(){
  if(!queue)return;
  cancelAnimationFrame(frame);queue=null;
  const done=resolvePreview;resolvePreview=null;
  $('skipPreview').hidden=true;$('dslProgress').value=0;
  if(view){({tx,ty,scale}=view);view=null}
  draw();
  badge.textContent=liveCount;done?.();
 }
 let started,duration,view,resolvePreview,index=0,previous=0;
 function fitQueue(ps){
  let x=1,y=1,X=0,Y=0;
  for(const p of ps){x=Math.min(x,p.x);y=Math.min(y,p.y);X=Math.max(X,p.x);Y=Math.max(Y,p.y)}
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(tx+x*image.width*scale>=15&&ty+y*image.height*scale>=15&&tx+X*image.width*scale<=w-15&&ty+Y*image.height*scale<=h-15)return;
  view={tx,ty,scale};
  scale=Math.min(scale,Math.max(1,w-48)/Math.max(1,(X-x)*image.width),Math.max(1,h-72)/Math.max(1,(Y-y)*image.height));
  tx=(w-(x+X)*image.width*scale)/2;ty=(h-(y+Y)*image.height*scale)/2;
 }
 canvas.addEventListener('wheel',e=>{
  if(queue){e.preventDefault();e.stopImmediatePropagation()}
 },{capture:true,passive:false});
 $('skipPreview').onclick=cancel;
 function preview(ps){
  endFlash();
  fitQueue(ps);queue=ps;index=previous=0;
  duration=Math.min(3600,Math.max(1200,ps.length*55));
  $('skipPreview').hidden=false;
  return new Promise(resolve=>{
   resolvePreview=resolve;
   started=performance.now();
   function tick(){
    if(!queue)return;
    const elapsed=performance.now()-started;
    if(index===queue.length-1&&elapsed>=duration+130){cancel();return}
    // Keep the entire interval between frames lit even on large boards.
    previous=index;
    index=Math.min(queue.length-1,Math.floor(elapsed*queue.length/duration));
    $('dslPoint').textContent='顺序预览  '+(index+1)+' / '+queue.length;
    $('dslValue').textContent=pointLabel(queue[index]);
    $('dslProgress').value=(index+1)/queue.length;
    draw();frame=requestAnimationFrame(tick);
   }
   tick();
  });
 }
 function overlay(){
  if(!queue)return;
  const i=index;
  badge.textContent='预览 '+(i+1)+' / '+queue.length;
  ctx.save();
  for(let j=Math.max(0,Math.min(previous,i-5));j<=i;j++){
   const p=queue[j],x=tx+p.x*image.width*scale,y=ty+p.y*image.height*scale;
   ctx.globalAlpha=j===i?1:.72;ctx.fillStyle=j===i?'#ff453a':'#00bfff';
   ctx.beginPath();ctx.arc(x,y,j===i?10:6,0,Math.PI*2);ctx.fill();
   if(j===i){
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    ctx.beginPath();ctx.arc(x,y,16,0,Math.PI*2);ctx.strokeStyle='#ff453a';ctx.lineWidth=3;ctx.stroke();
    ctx.font='600 12px Segoe UI';const w=ctx.measureText(pointLabel(p)).width+12;
    const left=Math.max(0,Math.min(canvas.clientWidth-w,x-w/2)),top=y<32?y+12:y-32;
    ctx.fillStyle='#102944';ctx.fillRect(left,top,w,20);ctx.fillStyle='#fff';ctx.fillText(pointLabel(p),left+6,top+14);
   }
  }
  ctx.restore();
 }
 window.sequenceUI={screenHint,prefs:()=>prefs,keyName:name,closeKey:e=>hitKey(e,prefs.close),panel,progress,rows,flash,flashing,preview,cancel,overlay,previewing:()=>!!queue,shortcut,matches};
 render();
})();
