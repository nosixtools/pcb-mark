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
 footer.insertAdjacentHTML('afterbegin','<div id="footerNote"><span id="credit">本程序由Hileu联合Nosix506共同开发</span></div>');
 $('footerNote').prepend($('status'));
 footer.insertAdjacentHTML('beforeend' ,'<div id="assetActions"><button id="saveCanvas" title="保存当前缩放范围和画布上的标记">保存图片</button><button id="saveWhole" title="保存完整底图、全部标记和测点明细，不受当前缩放影响">高清整图</button><button id="pictureDir">图片目录</button><button id="drawingDir">图纸目录</button><button id="recordDir" title="打开 Excel 测量记录所在目录">测量记录</button></div>');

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
  const legend=window.comparison?.active()?$('readingLegend'):null;
  if(legend)measureReport.updateLegend();
  copy.width=canvas.width;copy.height=canvas.height+(legend?.height||0);
  const pen=copy.getContext('2d');
  pen.fillStyle=getComputedStyle($('stage')).backgroundColor;
  pen.fillRect(0,0,copy.width,copy.height);
  draw();pen.drawImage(canvas,0,0);
  if(legend)pen.drawImage(legend,0,canvas.height,copy.width,legend.height);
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
 async function saveWhole(){
  const time=new Date(),stem=filename(projectMeta,time)+'-整图';
  const copy=wholeDrawing(time);
  const dimensions=copy.width+' × '+copy.height;
  const png=await new Promise(resolve=>copy.toBlob(resolve,'image/png'));
  copy.width=copy.height=1;
  if(!png)throw Error('无法生成高清 PNG');
  const path=await invoke('write_pcb_asset',{id:null,stem,data:await base64(png)});
  status('高清整图已保存 · '+dimensions+' · '+path);$('pictureDir').title=path;
 }
 $('saveWhole').onclick=async()=>{
  if(snapshot)return;
  if(!image)return status('请先打开图纸');
  if(busy||window.comparison?.active()&&!comparison.ready())return status('请等待当前操作结束后导出');
  $('saveWhole').disabled=true;status('正在生成高清整图…');
  try{snapshot=saveWhole();await snapshot}
  catch(e){status('整图保存失败 · '+(e.message||e))}
  finally{snapshot=null;$('saveWhole').disabled=false}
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
 async function saveReport(bytes,time){
  const stem=filename(projectMeta,time);
  return invoke('write_pcb_asset',{id:null,stem,report:true,data:await base64(new Blob([bytes]))});
 }
 const field=$('findDrawing');
 field.placeholder='搜索本地图纸、图片、Excel';
 field.setAttribute('aria-label',field.placeholder);
 const folders={library:'图纸目录',pictures:'图片目录',records:'测量记录'};
 const labels={drawing:'图纸',image:'图片',report:'Excel'};
 async function searchAssets(){
  const {rows,errors}=await invoke('list_pcb_assets');
  for(const row of rows){
   const parts=row.path.split(/[\\/]/);
   row.name=parts.pop();
   row.directory=[folders[row.kind],...parts].join(' / ');
   row.label=labels[row.format];
  }
  return {rows,errors};
 }
 document.body.insertAdjacentHTML('beforeend','<dialog id="assetPreview"><div><strong></strong><button>关闭</button></div><img alt="图片预览"></dialog>');
 const preview=$('assetPreview'),picture=preview.querySelector('img');
 preview.querySelector('button').onclick=()=>preview.close();
 preview.onclose=()=>{
  URL.revokeObjectURL(picture.src);picture.removeAttribute('src');
 };
 picture.onerror=()=>{preview.close();status('图片无法解码，请检查文件')};
 preview.onkeydown=e=>e.stopPropagation();
 let opening=false;
 async function openAsset({kind,path,format,name}){
  if(opening||busy||$('makeDrawing').disabled)return status('请先结束当前操作');
  opening=true;
  try{
   const bytes=await invoke('read_pcb_asset',{kind,path});
   if(busy||$('makeDrawing').disabled)return status('请先结束当前操作');
   if(format==='report')return measureReport.openHistory(bytes);
   if(format==='image'){
    const ext=name.split('.').pop().toLowerCase();
    preview.querySelector('strong').textContent=name;
    picture.src=URL.createObjectURL(new Blob([bytes],{type:'image/'+(ext==='jpg'?'jpeg':ext)}));
    preview.showModal();return;
   }
   // Reuse the mirrored project's identity so comparisons stay associated.
   const suffix=kind==='library'&&name===path&&name.match(/-([a-f0-9]{16})\.pcbpoints$/i);
   const id=suffix?(await lib.suggestions()).find(r=>r.id.replaceAll('-','').startsWith(suffix[1]))?.id:null;
   if(busy||$('makeDrawing').disabled)return;
   $('makeDrawing').click();
   await $('projectFile').onchange({target:{files:[new File([bytes],name)]},localAsset:{edit:true,id}});
  }catch(e){status('打开文件失败 · '+(e.message||e))}
  finally{opening=false}
 }
 window.pcbFiles={queue,flush,saveReport,searchAssets,openAsset};
 async function open(kind,button){
  button.disabled=true;
  try{
   if(kind==='library'){
    try{await flush()}catch(e){
     await invoke('open_pcb_folder',{kind});
     status('部分图纸同步失败，请检查图纸目录 · '+e);return;
    }
   }
   await invoke('open_pcb_folder',{kind});
   status('已打开'+button.textContent);
  }catch(e){status('打开目录失败 · '+e)}
  finally{button.disabled=false}
 }
 $('recordDir').onclick=()=>open('records',$('recordDir'));
 $('pictureDir').onclick=()=>open('pictures',$('pictureDir'));
 $('drawingDir').onclick=()=>open('library',$('drawingDir'));
})();
