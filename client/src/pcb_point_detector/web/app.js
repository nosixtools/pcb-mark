'use strict';
const $=id=>document.getElementById(id), canvas=$('canvas'), ctx=canvas.getContext('2d');
let image=null, imageData='', name='', points=[], selected=null, nextLabel=1, mode='select', sample=null, sampleColors=[], roi=null, boardview=null, projectMeta=null, archiveState=null;
let scale=1,tx=0,ty=0,undo=[],redo=[],gesture=null,space=false,busy=false,revision=0,dirty=false;
const status=text=>$('status').textContent=text;
const snapshot=()=>JSON.stringify({points,nextLabel,roi});
function checkpoint(){undo.push(snapshot());if(undo.length>60)undo.shift();redo=[];}
function changed(){revision++;dirty=true;render();autosave();}
function pointAt(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left-tx)/scale,y:(e.clientY-r.top-ty)/scale,sx:e.clientX-r.left,sy:e.clientY-r.top};}
function hit(p){let best=null,dist=13;for(const item of points){const d=Math.hypot(item.x*image.width-p.x,item.y*image.height-p.y)*scale;if(d<dist){dist=d;best=item;}}return best;}
function fit(){if(!image)return;scale=Math.min((canvas.clientWidth-40)/image.width,(canvas.clientHeight-40)/image.height);tx=(canvas.clientWidth-image.width*scale)/2;ty=(canvas.clientHeight-image.height*scale)/2;draw();}
function draw(){const dpr=window.devicePixelRatio||1;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);if(!image)return;
ctx.save();ctx.translate(tx,ty);ctx.scale(scale,scale);ctx.drawImage(image,0,0);ctx.restore();
if(roi&&!window.comparison?.active()){ctx.strokeStyle='#6dc8ff';ctx.setLineDash([5,4]);ctx.strokeRect(tx+roi[0]*scale,ty+roi[1]*scale,roi[2]*scale,roi[3]*scale);ctx.setLineDash([]);}
for(const p of points){if(p.photoGroup&&window.bench?.hideLead(p))continue;const x=tx+p.x*image.width*scale,y=ty+p.y*image.height*scale;if(x<-30||y<-30||x>canvas.clientWidth+30||y>canvas.clientHeight+30)continue;
const active=p.id===selected&&!window.sequenceUI?.previewing();
if(active){const pulse=(Math.sin(performance.now()/220)+1)/2;ctx.beginPath();ctx.arc(x,y,10+pulse*7,0,Math.PI*2);ctx.fillStyle=`rgba(255,35,45,${.12+pulse*.18})`;ctx.fill();ctx.strokeStyle=`rgba(255,45,55,${.4+pulse*.6})`;ctx.lineWidth=2;ctx.stroke();}
ctx.beginPath();ctx.arc(x,y,active?6:window.bench?3.4:4.5,0,Math.PI*2);ctx.fillStyle=window.comparison?.active()?window.comparison.color(p):window.bench?(active?'#ff453a':referenceReading(p)?'#30d158':p.review_reasons?.includes('low_contrast')?'#ff9f0a':p.group?'#54d9ff':'#ffbd43'):'#ff2535';ctx.fill();ctx.lineWidth=1.3;ctx.strokeStyle=window.bench?'#11243b':'#650811';ctx.stroke();
if($('labels').checked||window.sequenceUI?.flashing()){if(p.connector_pad&&p.group){
 const label=String(p.group_order);
 const above=y-(p.bbox_px[3]*scale/2)-12;
 const cy=above>=10?above:y+p.bbox_px[3]*scale/2+12;
 ctx.save();ctx.font='600 12px Segoe UI';ctx.textAlign='center';ctx.textBaseline='middle';
 const width=ctx.measureText(label).width+10;
 ctx.fillStyle=active?'#ce351c':'#113354';ctx.fillRect(x-width/2,cy-9,width,18);
 ctx.fillStyle='white';ctx.fillText(label,x,cy);ctx.restore();
}else{ctx.font='11px sans-serif';ctx.lineWidth=3;ctx.strokeStyle='#101923';ctx.strokeText(p.label,x+9,y-7);ctx.fillStyle='#fff';ctx.fillText(p.label,x+9,y-7);}}}
window.bench?.overlay();window.comparison?.overlay();window.sequenceUI?.overlay();$('zoom').textContent=Math.round(scale*100)+'%';}
// A legacy point can contain two separate captures. Never pair unrelated samples.
function latestReading(a,b){
 return !a||b&&(Date.parse(b.captured_at)||0)>(Date.parse(a.captured_at)||0)?b:a;
}
// 0.9.3 used the J8200 pin as the generated label. Keep that pin as metadata.
function pointLabel(p){
 if(p?.connectorTemplate&&p.label===p.group+'-'+String(p.pin_number).padStart(2,'0'))
  return p.group+'-'+String(p.group_order).padStart(2,'0');
 return p?.label;
}
function referenceReading(p){return latestReading(p?.measurement,p?.voltage_measurement)||p?.drawingReading}
function drawingOhmsText(p){
 const m=p?.drawingReading;
 return m?.status==='open'?'OPEN':Number.isFinite(m?.resistance_ohm)?m.resistance_ohm+' Ω':'未识别';
}
function measurementText(p){return readingText(referenceReading(p))}
function readingParts(m){
 const r=Number.isFinite(m?.resistance_ohm)?(m.resistance_source==='estimated'?'≈':'')+m.resistance_ohm.toFixed(2)+' Ω':'—';
 const v=Number.isFinite(m?.voltage_v)?m.voltage_v.toFixed(4)+' V':'—';
 if(['image','drawing'].includes(m.capture_mode)&&Number.isFinite(m.resistance_ohm)&&!Number.isFinite(m.voltage_v))return [r];
 return [r,v];
}
function readingText(m){
 if(!m)return '';
 return m.status==='open'?'OPEN':readingParts(m).join(' · ');
}

function render(){window.bench?.render();draw();$('empty').hidden=!!image;$('fileName').textContent=viewing?[projectMeta?.brand,projectMeta?.model,projectMeta?.board,projectMeta?.location,name].filter(Boolean).join(' / '):name||'未导入图片，可直接粘贴截图';$('counts').textContent=`${points.length} 个点 · ${points.filter(p=>p.review_status==='pending').length} 待确认`;
const current=points.find(p=>p.id===selected);$('pinInfo').textContent=current?.component?`${current.component} · 引脚 ${current.pin_number||current.pin_name||''} · ${current.side==='B'?'反面':'正面'} · ${current.net||'未命名网络'}`:'';$('label').value=pointLabel(current)||'';const list=$('points');list.replaceChildren();const query=$('search').value.toLowerCase();for(const p of points.filter(p=>[pointLabel(p),p.component,p.net,p.pin_number].some(v=>String(v||'').toLowerCase().includes(query)))){const b=document.createElement('button');const reasonNames={clipped:'边缘',occlusion_repaired:'遮挡修复',irregular_shape:'异形',low_contrast:'弱反光·复核'};const reasons=(p.review_reasons||[]).map(r=>reasonNames[r]||r);b.textContent=pointLabel(p)+(measurementText(p)?' · '+measurementText(p):'')+(p.source==='manual'?' · 手动':'')+(p.side?' · '+(p.side==='T'?'正面':'反面'):'')+(reasons.length?' · '+reasons.join('/'):'');b.title=p.connectorTemplate?pointLabel(p)+' · 原图脚号 '+p.pin_number:reasons.length?'需复核：'+reasons.join('、'):p.label;b.className=p.review_status+(p.id===selected?' chosen':'');b.dataset.pointId=p.id;b.onclick=()=>{if(busy)return;if(!viewing&&mode==='delete')removePoint(p.id);else choosePoint(p,true);};list.append(b);} window.bench?.filter(); }
function setMode(value){mode=value;window.bench?.syncTools();document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));canvas.style.cursor=value==='add'||value==='sample'||value==='roi'?'crosshair':'default';}
function removePoint(id){
 if(busy||viewing)return;
 const point=points.find(p=>p.id===id);
 if(!point){status('请先在图纸或列表中选择测点');return}
 checkpoint();gesture=null;points=points.filter(p=>p!==point);
 if(selected===id)selected=null;
 changed();status('已删除 '+point.label+'，可撤销');
}
$('clearPoints').onclick=async()=>{
 if(busy||viewing)return;
 if(!points.length){status('当前图纸没有测点');return}
 const measured=points.filter(p=>p.drawingReading||p.measurement||p.voltage_measurement).length;
 const message='清空当前图纸的全部 '+points.length+' 个测点'+(measured?'（含 '+measured+' 个已测阻值）':'')+'？底图和工程名称会保留。';
 busy=true;
 try{
  const ok=window.__TAURI__?await window.__TAURI__.core.invoke('ask_discard',{message}):confirm(message);
  if(!ok)return;
  checkpoint();gesture=null;points=[];nextLabel=1;selected=null;roi=null;
  $('search').value='';setMode('select');changed();status('全部测点已清空，可撤销');
 }finally{busy=false}
};
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{if(!image||busy)return;const p=pointAt(e);canvas.focus();canvas.setPointerCapture(e.pointerId);
if(e.button===2||space){gesture={type:'pan',sx:p.sx,sy:p.sy,tx,ty};return;}
if(p.x<0||p.y<0||p.x>=image.width||p.y>=image.height)return;
const target=hit(p);
if(!window.comparison?.active()&&mode==='sample'&&(!target||e.altKey)){const c=document.createElement('canvas');c.width=c.height=1;c.getContext('2d').drawImage(image,Math.floor(p.x),Math.floor(p.y),1,1,0,0,1,1);sample=Array.from(c.getContext('2d').getImageData(0,0,1,1).data).slice(0,3);if($('method').value!=='sample'){$('method').value='sample_shape';if(!sampleColors.some(c=>c.every((v,i)=>v===sample[i]))){if(sampleColors.length>=12){status('最多选择 12 种颜色，请先移除不用的颜色');return;}sampleColors.push(sample);}}renderPalette();revision++;dirty=true;autosave();status('颜色已添加，可继续取色；点击自动识别更新候选点');return;}
if(mode==='roi'){gesture={type:'roi',x:p.x,y:p.y,before:snapshot()};return;}
if(mode==='delete'){removePoint(target?.id);return;}
if(mode==='add'){if(target){selected=target.id;render();return;}checkpoint();const id=crypto.randomUUID();points.push({id,label:'P'+String(nextLabel++).padStart(3,'0'),x:p.x/image.width,y:p.y/image.height,source:'manual',review_status:'confirmed',...(boardview?{side:p.x<boardview.transform.panel_width?'T':'B'}:{})});window.bench?.added(points.at(-1));selected=id;changed();return;}
selected=target?.id||null;if(target&&!viewing&&(!window.bench||window.bench.editing()))gesture={type:'move',id:target.id,before:snapshot(),moved:false};render();};
canvas.onpointermove=e=>{if(!gesture)return;const p=pointAt(e);if(gesture.type==='pan'){tx=gesture.tx+p.sx-gesture.sx;ty=gesture.ty+p.sy-gesture.sy;draw();}else if(gesture.type==='move'){const item=points.find(v=>v.id===gesture.id);item.x=Math.max(0,Math.min(1,p.x/image.width));item.y=Math.max(0,Math.min(1,p.y/image.height));if(boardview&&item.side){const half=boardview.transform.panel_width/image.width;item.x=Math.max(item.side==='B'?half:0,Math.min(item.side==='T'?half:1,item.x));}item.review_status='confirmed';gesture.moved=true;draw();}else{const x=Math.max(0,Math.min(image.width,p.x)),y=Math.max(0,Math.min(image.height,p.y));roi=[Math.floor(Math.min(x,gesture.x)),Math.floor(Math.min(y,gesture.y)),Math.ceil(Math.abs(x-gesture.x)),Math.ceil(Math.abs(y-gesture.y))];draw();}};
canvas.onpointerup=()=>{if(gesture?.type==='move'&&gesture.moved||gesture?.type==='roi'){undo.push(gesture.before);redo=[];if(roi&&(roi[2]<2||roi[3]<2))roi=null;if(gesture.type==='roi'&&window.bench)setMode('select');changed();}gesture=null;};
canvas.onpointercancel=()=>{if(gesture?.before){const s=JSON.parse(gesture.before);points=s.points;roi=s.roi;nextLabel=s.nextLabel;render();}gesture=null;};
canvas.onwheel=e=>{if(!image)return;e.preventDefault();const p=pointAt(e);scale=Math.max(.02,Math.min(12,scale*Math.exp(-e.deltaY*.001)));tx=p.sx-p.x*scale;ty=p.sy-p.y*scale;draw();};
new ResizeObserver(()=>{const d=window.devicePixelRatio||1;canvas.width=canvas.clientWidth*d;canvas.height=canvas.clientHeight*d;draw();}).observe($('stage'));
function pack(){projectMeta??=ProjectFormat.fresh();return {project:projectMeta,_archive:archiveState,schema_version:1,name,image:imageData,width:image.width,height:image.height,points,next_label:nextLabel,roi,sample_colors:sampleColors,boardview};}
async function download(filename,contents,mime='application/json'){const a=document.createElement('a');const url=URL.createObjectURL(new Blob([contents],{type:mime}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;}

async function loadData(data){const im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('无法读取图片'));im.src=data;});if(im.width*im.height>24000000)throw Error('图片超过 2400 万像素，请裁切后导入');return im;}
function fileData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});}
async function importImage(file,{recognize=false,replaceApproved=false}={}){if(busy||!file)return;if(!replaceApproved&&image&&!window.drawingLibrary?.saved()&&dirty&&!confirm('替换图片会清空当前测点，继续吗？'))return;try{if(file.size>24*1024*1024)throw Error('图片超过 24 MB');const raw=await fileData(file);if(!/^data:image\/(png|jpeg|webp);base64,/.test(raw))throw Error('仅支持 PNG、JPEG 或 WebP 图片');const im=await loadData(raw);imageData=raw;image=im;name=file.name;projectMeta=newProjectMeta();archiveState=null;renderProjectMeta();boardview=null;sample=null;sampleColors=[];renderPalette();points=[];nextLabel=1;selected=null;roi=null;undo=[];redo=[];revision++;dirty=true;fit();render();autosave();$('method').onchange();if(recognize||$('autoRecognize').checked){$('method').value='auto';await $('detect').onclick();}}catch(e){status(e.message);}}
async function restore(project){if(project.schema_version!==1||typeof project.image!=='string'||!project.image.startsWith('data:image/')||!Array.isArray(project.points)||project.points.length>10000)throw Error('不支持的项目文件');const im=await loadData(project.image);if(project.width!==im.width||project.height!==im.height)throw Error('底图尺寸与坐标不一致');const ids=new Set();for(const p of project.points){if(typeof p.id!=='string'||ids.has(p.id)||typeof p.label!=='string'||p.label.length>80||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1||!['pending','confirmed'].includes(p.review_status))throw Error('测点数据无效');ids.add(p.id);}
if(project.boardview&&(project.boardview.format!=='BVRAW_FORMAT_3'||!project.boardview.transform||!Number.isFinite(project.boardview.transform.panel_width)||Math.abs(project.boardview.transform.panel_width-im.width/2)>1))throw Error('BVR3 项目板面信息无效');
const metadata=project.project||ProjectFormat.fresh();ProjectFormat.checkProject(metadata);projectMeta=metadata;archiveState=project._archive||null;renderProjectMeta();
boardview=project.boardview||null;sampleColors=Array.isArray(project.sample_colors)?project.sample_colors.filter(c=>Array.isArray(c)&&c.length===3&&c.every(v=>Number.isInteger(v)&&v>=0&&v<=255)).slice(0,12):[];sample=sampleColors.at(-1)||null;renderPalette();image=im;imageData=project.image;name=String(project.name||'未命名');points=project.points;nextLabel=Math.max(Number.isInteger(project.next_label)?project.next_label:1,points.length+1,...points.map(p=>/^P\d+$/.test(p.label)?Number(p.label.slice(1))+1:1));roi=null;selected=null;undo=[];redo=[];revision++;dirty=false;fit();render();$('method').onchange();}
$('importFile').onclick=()=>{if(!busy)$('drawingFile').click()};
$('drawingFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file||busy)return;
 if(/\.bvr3?$/i.test(file.name))await importBvr(file);
 else if(/\.(png|jpe?g|webp)$/i.test(file.name)||/^image\/(png|jpeg|webp)$/i.test(file.type))await importImage(file);
 else status('请选择 PNG、JPEG、WebP 图片或 BVR3 图纸');
};
$('openProject').onclick=()=>$('projectFile').click();$('projectFile').onchange=async e=>{const f=e.target.files[0];if(!f||busy)return;try{if(f.size>40*1024*1024)throw Error('项目文件过大');if(!window.drawingLibrary?.saved()&&dirty&&!confirm('打开项目会替换当前内容，继续吗？'))return;busy=true;
 const decoded=await ProjectFormat.decode(await f.arrayBuffer()),p=decoded.legacy;
 if(!p.image&&p.boardview){const t=p.boardview.transform;p.image=drawBvrBase(p.boardview,{width:p.width,height:p.height,scale:t.scale,panelWidth:t.panel_width,project:(pos,side)=>[(side==='B'?t.panel_width:0)+t.padding_x+(pos[0]-t.minX)*t.scale,t.padding_y+(t.maxY-pos[1])*t.scale]});}
 await restore(p);window.drawingLibrary?.opened(e.localAsset);setMode(boardview?'select':(['sample_shape','sample'].includes($('method').value)?'sample':'select'));autosave();status(decoded.migrated?'旧 JSON 工程已迁移，下次保存为压缩工程':'压缩工程已打开');
 }catch(e){status('打开失败：'+e.message);}finally{busy=false;$('projectFile').value='';}};
$('save').onclick=async()=>{if(!image||busy)return;busy=true;const before=revision;try{status('正在压缩工程…');const encoded=await ProjectFormat.encode(pack());const done=await download(ProjectFormat.filename(encoded.project),encoded.bytes,'application/zip');if(done){projectMeta=revision===before?encoded.project:{...projectMeta,revision:encoded.project.revision,updated_at:encoded.project.updated_at};archiveState=encoded.archive;if(revision===before)dirty=false;autosave();status('工程已保存 · 协议 '+encoded.archive.manifest.protocol_version+' · 修订 '+projectMeta.revision+' · '+(encoded.bytes.length/1024).toFixed(1)+' KB');}else status('已取消保存');}catch(e){status('保存失败：'+e.message);}finally{busy=false;}};
$('export').onclick=async()=>{if(!image||busy)return;try{const p=pack();delete p.image;delete p._archive;await download('points.json',JSON.stringify(p,null,2));status('已导出坐标 JSON（不含底图，不是完整工程包）');}catch(e){status('导出失败：'+e.message);}};
$('detect').onclick=async()=>{if(!image||busy)return;if(boardview){status('BVR3 已包含焊盘坐标，可直接选择、拖动或手动补点');return;}setMode('select');busy=true;const detectionStarted=performance.now();$('detect').disabled=true;status('正在本机识别…');const version=revision;try{const options={mode:$('method').value,min_area:Number($('minArea').value),split_holes:$('split').checked,tolerance:Number($('tolerance').value),sample_rgb:sample,sample_colors:sampleColors,roi};const response=await fetch('/detect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:imageData,options})});const result=await response.json();if(!response.ok)throw Error(result.error);if(version!==revision)throw Error('图片或测点已变化，请重新识别');checkpoint();const inRoi=p=>!roi||(p.x*image.width>=roi[0]&&p.y*image.height>=roi[1]&&p.x*image.width<=roi[0]+roi[2]&&p.y*image.height<=roi[1]+roi[3]);const protectedGroups=new Set(points.filter(p=>p.group&&(p.drawingReading||p.measurement||p.voltage_measurement||p.review_status==='confirmed'||!inRoi(p))).map(p=>p.group));points=points.filter(p=>protectedGroups.has(p.group)||p.drawingReading||p.measurement||p.voltage_measurement||p.source==='manual'||p.review_status==='confirmed'||!inRoi(p));let added=0;for(const p of (window.sequenceUI?.rows()?PadNavigation.rowOrder:PadNavigation.localOrder)(result.candidates.map(p=>({...p,id:p.candidate_id})),image.width,image.height)){if(points.some(q=>Math.hypot((q.x-p.x)*image.width,(q.y-p.y)*image.height)<(p.photoGroup?Math.min(...p.bbox_px.slice(2))*.75:8)))continue;points.push({...p,id:p.candidate_id,label:'P'+String(nextLabel++).padStart(3,'0')});added++;}selected=null;window.bench?.group(result.photo);changed();window.sequenceUI?.flash();status(`新增 ${added} 个候选点；请检查后确认。${result.message||'已有人工点和已确认点已保留。'} 算法 ${Math.round(result.timing?.detect_ms||result.elapsed_ms||0)} ms / 总计 ${Math.round(performance.now()-detectionStarted)} ms`);}catch(e){status('识别失败：'+e.message);}finally{busy=false;$('detect').disabled=false;if(mode==='select'&&['sample_shape','sample'].includes($('method').value))setMode('sample');}};
$('confirm').onclick=()=>{if(busy||!points.length)return;checkpoint();points.forEach(p=>p.review_status='confirmed');changed();status('候选点已确认');};
function renderPalette(){const list=$('palette');list.replaceChildren();sampleColors.forEach((c,i)=>{const b=document.createElement('button');b.textContent='RGB '+c.join(',')+' ×';b.style.borderLeft=`16px solid rgb(${c.join(',')})`;b.title='点击移除该颜色';b.onclick=()=>{if(busy)return;sampleColors.splice(i,1);renderPalette();revision++;dirty=true;autosave();};list.append(b);});$('color').style.background=sample?`rgb(${sample.join(',')})`:'';}
$('clearColors').onclick=()=>{if(busy)return;sampleColors=[];sample=null;renderPalette();revision++;dirty=true;autosave();if(!boardview&&['sample_shape','sample'].includes($('method').value))setMode('sample');status('已清空颜色，点击焊盘重新取色');};
$('method').onchange=()=>{if(busy)return;const picking=!boardview&&['sample_shape','sample'].includes($('method').value);setMode(picking?'sample':'select');status(picking?'直接连续点击焊盘取色，然后开始识别；Esc 退出取色':'已切换识别方式');};

$('clearRoi').onclick=()=>{checkpoint();roi=null;changed();};
$('remove').onclick=()=>{if(!busy)removePoint(selected);};$('rename').onclick=()=>{if(busy)return;const p=points.find(p=>p.id===selected),label=$('label').value.trim();if(p&&label){checkpoint();p.label=label;p.review_status='confirmed';changed();}};
function history(from,to){if(busy||!from.length)return;if(window.bench)setMode('select');to.push(snapshot());const s=JSON.parse(from.pop());points=s.points;nextLabel=s.nextLabel;roi=s.roi;selected=null;changed();if(window.bench)status(from===undo?'已撤销，可重做或重新识别':'已重做');}
$('undo').onclick=()=>history(undo,redo);$('redo').onclick=()=>history(redo,undo);
$('fit').onclick=fit;$('labels').onchange=draw;$('search').oninput=render;document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 if(busy||viewing)return;
 setMode(b.dataset.mode===mode?'select':b.dataset.mode);
 if(mode==='delete')status('点击图纸或列表中的测点即可删除，Esc 退出');
});
window.addEventListener('keydown',e=>{if(busy||$('library').open||$('captureDialog').open)return;if(!window.sequenceUI&&(e.metaKey||e.ctrlKey)&&e.shiftKey&&e.code==='KeyX'){e.preventDefault();if(!e.repeat)$('captureScreen').click();return;}if(e.key==='Escape'&&['sample','delete'].includes(mode)){setMode('select');status('已返回选择模式');return;}if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)||document.activeElement.isContentEditable)return;if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();if(!busy&&image){const p=PadNavigation.neighbor(points,selected,e.key,image.width,image.height,$('lockGroup').checked);if(p)choosePoint(p);else status('该方向没有可选焊盘'+($('lockGroup').checked?'（可取消组内限制）':''));}return;}if(!e.ctrlKey&&!e.metaKey&&(e.key==='['||e.key===']')){e.preventDefault();stepPoint(e.key===']'?1:-1);return;}if(e.code==='Space'){space=true;e.preventDefault();}if(viewing||window.comparison?.active())return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();if(!busy)removePoint(selected);}if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();history(e.shiftKey?redo:undo,e.shiftKey?undo:redo);}if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();$('save').click();}});window.addEventListener('keyup',e=>{if(e.code==='Space')space=false;});window.addEventListener('blur',()=>space=false);
window.addEventListener('paste',e=>{const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item&&!$('library').open){e.preventDefault();importImage(item.getAsFile());}});
window.addEventListener('beforeunload',e=>{if(dirty&&!window.drawingLibrary?.saved()){e.preventDefault();e.returnValue='';}});
let viewing=false;
function autosave(){if(image)window.drawingLibrary?.save();}
setInterval(()=>{if(selected&&!document.hidden)draw();},40);

function choosePoint(p,center=false){if(!p||!image)return;selected=p.id;const x=tx+p.x*image.width*scale,y=ty+p.y*image.height*scale;
 if(center||x<30||y<30||x>canvas.clientWidth-30||y>canvas.clientHeight-30){tx=canvas.clientWidth/2-p.x*image.width*scale;ty=canvas.clientHeight/2-p.y*image.height*scale;}
 render();canvas.focus({preventScroll:true});$('points').querySelector('.chosen')?.scrollIntoView({block:'nearest'});status('当前 '+pointLabel(p)+(p.group?' · '+p.group:''));}
function stepPoint(delta){if(busy||!points.length)return;const current=points.find(p=>p.id===selected);let scope=current?.group?points.filter(p=>p.group===current.group).sort((a,b)=>(a.group_order||0)-(b.group_order||0)):points;
 const index=scope.findIndex(p=>p.id===selected);const next=index<0?0:index+delta;if(next<0||next>=scope.length){status('已到本组'+(delta<0?'第一个':'最后一个')+'焊盘');return;}choosePoint(scope[next]);}
$('previous').onclick=()=>stepPoint(-1);$('next').onclick=()=>stepPoint(1);
$('renumber').onclick=()=>{
 if(busy||!image)return;if(!roi){status('请先用“框选识别区域”框住一个芯片或测量区域');return;}
 const group=$('groupName').value.trim();if(!group){status('请填写组名，例如 U1');$('groupName').focus();return;}
 const inside=p=>{const x=p.x*image.width,y=p.y*image.height;return x>=roi[0]&&x<=roi[0]+roi[2]&&y>=roi[1]&&y<=roi[1]+roi[3];};const scope=points.filter(inside);
 if(!scope.length){status('框选区域内没有焊盘');return;}
 if(points.some(p=>p.group===group&&!inside(p))){status('该组名已有区域外测点，请使用新组名，或框选完整原组');return;}
 const value=$('orderMode').value,ordered=value==='near'?PadNavigation.localOrder(scope,image.width,image.height,selected):PadNavigation.perimeterOrder(scope,image.width,image.height,value==='cw',selected);
 const labels=new Set(ordered.map((p,i)=>group+'-'+String(i+1).padStart(2,'0')));
 if(points.some(p=>!inside(p)&&labels.has(p.label))){status('编号与区域外点位重名，请更换组名');return;}
 checkpoint();ordered.forEach((p,i)=>{p.original_label??=p.label;p.group=group;p.group_order=i+1;p.label=group+'-'+String(i+1).padStart(2,'0');p.review_status='confirmed';});
 const at=Math.min(...scope.map(p=>points.indexOf(p)));points=points.filter(p=>!inside(p));points.splice(at,0,...ordered);changed();choosePoint(ordered[0]);status('已按测量顺序编号 '+group+'，共 '+ordered.length+' 点；可撤销，不代表真实引脚编号');
};

// The initially selected custom-color mode is ready to sample after import.
$('method').onchange();

function drawBvrBase(board,layout){
 const c=document.createElement('canvas');c.width=layout.width;c.height=layout.height;const g=c.getContext('2d');
 g.fillStyle='#0b1118';g.fillRect(0,0,c.width,c.height);g.strokeStyle='#334151';g.beginPath();g.moveTo(layout.panelWidth,0);g.lineTo(layout.panelWidth,c.height);g.stroke();
 for(const side of ['T','B']){
  g.fillStyle='#dce5ef';g.font='20px sans-serif';g.fillText(side==='T'?'正面 TOP':'反面 BOTTOM（同一坐标视角）',(side==='B'?layout.panelWidth:0)+24,32);
  g.strokeStyle='#71977b';g.lineWidth=2;
  for(const line of [...board.outlines,...board.segments]){g.beginPath();line.forEach((p,i)=>{const q=layout.project(p,side);if(i)g.lineTo(...q);else g.moveTo(...q);});g.stroke();}
  for(const pin of board.pins.filter(p=>p.side===side||p.side==='O')){const [x,y]=layout.project(pin.position,side);g.fillStyle=pin.net.toUpperCase()==='GND'?'#849391':'#dcb866';g.beginPath();g.arc(x,y,Math.max(2,pin.radius*layout.scale),0,2*Math.PI);g.fill();}
 }
 return c.toDataURL('image/png');
}
async function importBvr(file){
 try{if(file.size>8*1024*1024)throw Error('BVR3 文件超过 8 MB');
 if(!window.drawingLibrary?.saved()&&dirty&&!confirm('打开项目会替换当前内容，继续吗？'))return;
 busy=true;status('正在导入 BVR3…');const board=BVR3.parse(await file.text()),layout=BVR3.layout(board);
 const data=drawBvrBase(board,layout),im=await loadData(data);
 image=im;imageData=data;name=file.name;projectMeta=newProjectMeta();archiveState=null;renderProjectMeta();points=layout.points;boardview={...board,transform:layout.transform,source_name:file.name};
 nextLabel=1;selected=null;roi=null;sample=null;sampleColors=[];undo=[];redo=[];revision++;dirty=true;
 setMode('select');renderPalette();fit();render();autosave();
 status(`已导入 ${board.parts.length} 个元件、${board.pins.length} 个焊盘；正反面并排显示${board.warnings.length?'；部分扩展字段仅保留原文':''}`);
 }catch(error){status('导入失败：'+error.message);}finally{busy=false;}
}

function previewFilename(){
 const el=$('filenamePreview');
 el.title=el.textContent=ProjectFormat.filename(projectMeta||{});
}
function newProjectMeta(){
 window.drawingLibrary?.created();
 const next=ProjectFormat.fresh();
 for(const key of ['brand','model','board','location'])next[key]=$('project_'+key).value.trim();
 return next;
}
previewFilename();
function renderProjectMeta(){previewFilename();for(const key of ['brand','model','board','location'])$('project_'+key).value=projectMeta?.[key]||'';}
for(const key of ['brand','model','board','location'])$('project_'+key).oninput=()=>{projectMeta??=ProjectFormat.fresh();projectMeta[key]=$('project_'+key).value.trim();previewFilename();revision++;if(image){dirty=true;autosave();}};

$('captureScreen').onclick=async()=>{if(busy)return;if(image&&!window.drawingLibrary?.saved()&&dirty&&!confirm('替换图片会清空当前测点，继续吗？'))return;
 busy=true;$('captureScreen').disabled=true;try{status('请选择其他软件中的图纸区域，Esc 可取消');const file=await ScreenCapture.take();busy=false;if(file)await importImage(file,{recognize:true,replaceApproved:true});else status('未取得截图。若未主动取消，请检查系统屏幕录制权限，或用系统截图后粘贴');}catch(e){status(e.name==='NotAllowedError'?'截图已取消或未获授权，可使用系统截图后粘贴':('截图失败：'+(e.message||e)));}finally{busy=false;$('captureScreen').disabled=false;}};
