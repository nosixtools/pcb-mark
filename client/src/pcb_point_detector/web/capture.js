/* One explicitly requested frame, never a recording. Tracks stop before cropping. */
(function(root){
'use strict';
async function crop(frame){
 const dialog=document.getElementById('captureDialog'),canvas=document.getElementById('capturePreview'),ctx=canvas.getContext('2d');
 canvas.width=frame.width;canvas.height=frame.height;let start=null,rect=null;
 const draw=()=>{ctx.drawImage(frame,0,0);if(rect){ctx.strokeStyle='#ff2535';ctx.lineWidth=Math.max(2,canvas.width/canvas.clientWidth*2);ctx.strokeRect(...rect);}};
 const position=e=>{const b=canvas.getBoundingClientRect();return [Math.max(0,Math.min(canvas.width,(e.clientX-b.left)*canvas.width/b.width)),Math.max(0,Math.min(canvas.height,(e.clientY-b.top)*canvas.height/b.height))];};
 return new Promise(resolve=>{
  let done=false;const finish=result=>{if(done)return;done=true;dialog.close();resolve(result);};
  canvas.onpointerdown=e=>{start=position(e);canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!start)return;const end=position(e);rect=[Math.floor(Math.min(start[0],end[0])),Math.floor(Math.min(start[1],end[1])),Math.ceil(Math.abs(end[0]-start[0])),Math.ceil(Math.abs(end[1]-start[1]))];draw();};
  canvas.onpointerup=()=>{start=null;if(rect&&(rect[2]<4||rect[3]<4))rect=null;draw();};
  document.getElementById('captureCancel').onclick=()=>finish(null);dialog.oncancel=()=>finish(null);dialog.onclose=()=>{if(!done){done=true;resolve(null);}};
  document.getElementById('captureAccept').onclick=()=>{const [x,y,w,h]=rect||[0,0,frame.width,frame.height];const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(frame,x,y,w,h,0,0,w,h);c.toBlob(blob=>finish(blob?new File([blob],'截图.png',{type:'image/png'}):null),'image/png');};
  dialog.showModal();draw();
 });
}
async function take(){
 if(root.__TAURI__){const bytes=await root.__TAURI__.core.invoke('capture_screen');return bytes?.byteLength||bytes?.length?new File([new Uint8Array(bytes)],'截图.png',{type:'image/png'}):null;}
 if(!navigator.mediaDevices?.getDisplayMedia)throw Error('此浏览器不支持屏幕截图，请使用系统截图后粘贴');
 let stream,video;
 try{
  stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});video=document.createElement('video');video.muted=true;video.srcObject=stream;
  await video.play();
  if(!video.videoWidth||!video.videoHeight)throw Error('屏幕画面尚未就绪，请重试');
  if(video.videoWidth*video.videoHeight>48000000)throw Error('屏幕过大，请选择单个窗口');
  const frame=document.createElement('canvas');frame.width=video.videoWidth;frame.height=video.videoHeight;frame.getContext('2d').drawImage(video,0,0);
  stream.getTracks().forEach(t=>t.stop());video.srcObject=null;
  return await crop(frame);
 }finally{stream?.getTracks().forEach(t=>t.stop());if(video)video.srcObject=null;}
}
root.ScreenCapture={take};
})(globalThis);
