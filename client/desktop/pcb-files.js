'use strict';
(()=>{
 const invoke=window.__TAURI__.core.invoke;
 const lib=window.drawingLibrary,queued=new Set();
 let timer,working,snapshot;
 $('openProject').onclick=async()=>{
  if(busy||$('openProject').disabled)return;
  $('openProject').disabled=true;
  try{
   const bytes=await invoke('open_project');
   if(!bytes?.byteLength)return;
   const file=new File([bytes],'drawing.pcbpoints');
   await $('projectFile').onchange({target:{files:[file]}});
  }catch(e){status('打开图纸失败 · '+e)}
  finally{$('openProject').disabled=false}
 };
 const footer=document.querySelector('.workspace footer');
 footer.insertAdjacentHTML('beforeend','<div id="assetActions"><button id="saveCanvas" title="保存当前缩放范围和画布上的标记">保存图片</button><button id="pictureDir">图片目录</button><button id="drawingDir">图纸目录</button></div>');

 function filename(meta,time){
  const fields=['brand','model','board','location'];
  const limited={};
  for(const key of fields){
   let text='';
   for(const ch of String(meta?.[key]||'')){
    if(new TextEncoder().encode(text+ch).length>48)break;
    text+=ch;
   }
   limited[key]=text;
  }
  const base=ProjectFormat.filename(limited).replace(/\.pcbpoints$/,'');
  if(!time)return base;
  const pad=n=>String(n).padStart(2,'0');
  return base+'-'+time.getFullYear()+pad(time.getMonth()+1)+pad(time.getDate())+'-'+pad(time.getHours())+pad(time.getMinutes())+pad(time.getSeconds());
 }
 function base64(blob){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result.split(',')[1]);
   reader.onerror=()=>reject(reader.error);
   reader.readAsDataURL(blob);
  });
 }
 async function saveCanvas(){
  if(!image){status('请先打开图纸');return}
  const stem=filename(projectMeta,new Date());
  const copy=document.createElement('canvas');
  copy.width=canvas.width;copy.height=canvas.height;
  const pen=copy.getContext('2d');
  pen.fillStyle=getComputedStyle($('stage')).backgroundColor;
  pen.fillRect(0,0,copy.width,copy.height);
  draw();pen.drawImage(canvas,0,0);
  const png=await new Promise(resolve=>copy.toBlob(resolve,'image/png'));
  if(!png)throw Error('无法生成 PNG 图片');
  const path=await invoke('write_pcb_asset',{id:null,stem,data:await base64(png)});
  status('图片已保存 · '+path);$('pictureDir').title=path;
 }
 $('saveCanvas').onclick=async()=>{
  if(snapshot)return;
  $('saveCanvas').disabled=true;
  try{snapshot=saveCanvas();await snapshot}
  catch(e){status('图片保存失败 · '+e)}
  finally{snapshot=null;$('saveCanvas').disabled=false}
 };
 // Serialize disk copies from committed IndexedDB snapshots, never from the live canvas.
 function queue(id){
  if(!id)return;
  queued.add(id);clearTimeout(timer);
  timer=setTimeout(()=>flush().catch(e=>status('图纸目录同步失败，本机记录仍保留 · '+e)),1200);
 }
 async function drain(){
  let failed;
  while(queued.size){
   const id=queued.values().next().value;
   queued.delete(id);
   try{
    const saved=await lib.stored(id);
    if(!saved)continue;
    const {bytes}=await ProjectFormat.encode(saved);
    await invoke('write_pcb_asset',{id,stem:filename(saved.project),data:await base64(new Blob([bytes]))});
   }catch(e){failed=e}
  }
  if(failed)throw failed
 }
 async function flush(){
  clearTimeout(timer);
  if(snapshot)await snapshot;
  if(working)await working;
  if(queued.size&&!working){
   working=drain();
   try{await working}finally{working=null}
  }
 }
 window.pcbFiles={queue,flush};
 async function open(kind,button){
  button.disabled=true;
  try{
   if(kind==='library'){
    status('正在同步图库工程…');
    for(const row of await lib.suggestions())queued.add(row.id);
    try{await flush()}catch(e){
     await invoke('open_pcb_folder',{kind});
     status('部分图纸同步失败，请检查图纸目录 · '+e);return;
    }
   }
   await invoke('open_pcb_folder',{kind});
   status(kind==='library'?'已打开图纸目录':'已打开图片目录');
  }catch(e){status('打开目录失败 · '+e)}
  finally{button.disabled=false}
 }
 $('pictureDir').onclick=()=>open('pictures',$('pictureDir'));
 $('drawingDir').onclick=()=>open('library',$('drawingDir'));
})();
