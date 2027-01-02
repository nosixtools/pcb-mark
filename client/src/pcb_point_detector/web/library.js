'use strict';
(()=>{
 const dialog=$('library'),query=$('libQuery');
 let db,active=null,serial=0,savedRevision=-1;
 const askUser=msg=>window.__TAURI__?window.__TAURI__.core.invoke('ask_discard',{message:msg}):confirm(msg);
 const read=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
 const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error)});
 const get=(store,key)=>read(db.transaction(store).objectStore(store).get(key));
 function display(view){
  viewing=!!view&&!!image;gesture=null;setMode('select');
  document.body.classList.toggle('viewing',viewing);
  $('viewDrawing').disabled=!image;
  $('viewDrawing').textContent=viewing?'编辑图纸':'看图';
  $('editCurrent').disabled=!image;
  $('fileName').textContent=viewing?[projectMeta?.brand,projectMeta?.model,projectMeta?.board,projectMeta?.location,name].filter(Boolean).join(' / '):name||'未导入图片，可直接粘贴截图';
  if(image)requestAnimationFrame(fit);
  if(window.comparison?.active())render();
 }
 function commit(){
  if(!db||!image||!active)return;
  const t=db.transaction(['files','catalog','draft'],'readwrite');
  const p=pack(),m=p.project;
  t.objectStore('files').put(p,active);
  t.objectStore('catalog').put({id:active,keywords:[m.brand,m.model,m.board,m.location],title:[m.brand,m.model,m.board,m.location].filter(Boolean).join(' / ')||name,name,count:points.length,time:Date.now()},active);
  const state=t.objectStore('draft');state.put(active,'last');state.delete('current');
  const version=revision,id=active;
  return done(t).then(()=>{savedRevision=version;window.pcbFiles?.queue(id)});
 }
 function save(){
  try{commit()?.catch(failed)}catch{failed()}
 }
 function failed(){status('本机保存失败，请导出工程备份');$('libNote').textContent='无法写入图纸库，请导出工程备份。'}
 function newEntry(view,id){active=id||crypto.randomUUID();$('search').value='';display(view)}
 async function closeCurrent(){
  if(!image||busy)return;
  if(!db||!active){status('图库未就绪，请稍后重试');return}
  busy=true;
  try{
   if(savedRevision!==revision)await commit();
   const t=db.transaction('draft','readwrite');
   t.objectStore('draft').delete('last');await done(t);
   active=null;cache=null;savedRevision=-1;image=null;imageData='';name='';boardview=null;
   projectMeta=null;archiveState=null;points=[];selected=null;nextLabel=1;roi=null;
   undo=[];redo=[];sample=null;sampleColors=[];dirty=false;revision++;
   $('search').value='';$('findDrawing').value='';$('method').value='auto';
   renderProjectMeta();renderPalette();display(false);render();
   status('画布已清空，原图和测量记录可从图库重新打开');
  }catch{status('本机保存失败，已保留当前图片，请先导出工程')}
  finally{busy=false}
 }
 window.drawingLibrary={
  currentId:()=>active,
  stored:id=>get('files',id),
  async readComparison(id){
   const [standard,legacy]=await Promise.all(['comparison:','comparison:voltage:'].map(key=>get('draft',key+id)));
   const rows=new Map(standard||[]);
   for(const [key,row] of legacy||[]){
    const prior=rows.get(key);
    if(!prior||latestReading(prior.measurement,row.measurement)===row.measurement)rows.set(key,row);
   }
   return Array.from(rows);
  },
  writeComparison(id,rows){
   if(!db||!id||active!==id)throw Error('请重新打开标准图纸');
   const t=db.transaction('draft','readwrite');
   t.objectStore('draft').put(rows,'comparison:'+id);
   t.objectStore('draft').delete('comparison:voltage:'+id);
   return done(t);
  },
  suggestions:async()=>db?read(db.transaction('catalog').objectStore('catalog').getAll()):[],
  save,commit,closeCurrent,saved:()=>savedRevision===revision,created:()=>newEntry(false),opened:options=>newEntry(!options?.edit,options?.id)};
 async function select(id,view){
  if(busy)return;
  busy=true;
  try{
   if(image&&dirty&&savedRevision!==revision)await commit();
   if(id!==active){
    const data=await get('files',id);
    if(!data)throw Error('本地图纸已移除');
    await restore(data);savedRevision=revision;active=id;$('search').value='';render();
   }
   display(view);dialog.close();$('findDrawing').value='';
   const t=db.transaction(['draft','catalog'],'readwrite');t.objectStore('draft').put(id,'last');
   const catalog=t.objectStore('catalog'),req=catalog.get(id);
   req.onsuccess=()=>{if(req.result)catalog.put({...req.result,time:Date.now()},id)};
   await done(t);
   status(view?'看图模式 · 方向键切换测点':'制作图纸 · 修改自动保存在本机');
  }catch(e){$('libNote').textContent=e.message;status('打开图纸失败，请重新导入')}finally{busy=false}
 }
 async function remove(row){
  if(busy||!await askUser('从本机移除「'+row.title+'」？已导出的文件会保留。'))return;
  const t=db.transaction(['files','catalog','draft'],'readwrite');
  for(const store of ['files','catalog'])t.objectStore(store).delete(row.id);
  t.objectStore('draft').delete('comparison:'+row.id);
  t.objectStore('draft').delete('comparison:voltage:'+row.id);
  if(row.id===active)t.objectStore('draft').delete('last');
  await done(t);
  if(row.id===active){
   active=null;image=null;imageData='';name='';projectMeta=null;archiveState=null;boardview=null;
   points=[];sampleColors=[];sample=null;undo=[];redo=[];roi=null;selected=null;dirty=false;revision++;
   renderProjectMeta();renderPalette();display(false);render();status('已移除本地图纸');
  }
  await list();
 }
 async function list(){
  const token=++serial,box=$('drawings');
  if(!db){box.textContent='正在连接本地图纸库';return}
  const rows=await read(db.transaction('catalog').objectStore('catalog').getAll());
  if(token!==serial)return;
  const terms=query.value.trim().toLowerCase().split(/\s+/);
  box.replaceChildren();
  for(const row of rows.sort((a,b)=>b.time-a.time)){
   if(!terms.every(q=>(row.title+' '+row.name).toLowerCase().includes(q)))continue;
   const line=document.createElement('div'),title=document.createElement('button'),detail=document.createElement('small');
   title.textContent=(row.id===active?'当前 · ':'')+row.title;
   detail.textContent=row.name+' · '+row.count+' 个测点 · '+new Date(row.time).toLocaleString();
   title.append(detail);title.onclick=()=>select(row.id,true);line.append(title);
   for(const [label,action] of [['编辑',()=>select(row.id,false)],['移除',()=>remove(row)]]){
    const b=document.createElement('button');b.textContent=label;b.onclick=action;line.append(b);
   }
   box.append(line);
  }
  if(!box.children.length)box.textContent=rows.length?'没有匹配的图纸':'本机还没有图纸，可选择“制作图纸”或打开工程。';
 }
 function tab(make){
  $('make').hidden=!make;$('catalog').hidden=make;
  $('makeTab').classList.toggle('active',make);$('manageTab').classList.toggle('active',!make);
  if(!make){list();query.focus()}
 }
 function show(){
  if(busy)return;
  query.value=$('findDrawing').value;dialog.showModal();tab(false);
 }
 $('manage').onclick=show;
 const field=$('findDrawing'),popup=$('suggestions');
 let generation=0,choices=[],cursor=0,cache=null;
 const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[\s_./-]+/g,'');
 function hide(){
  generation++;popup.hidden=true;field.setAttribute('aria-expanded','false');field.removeAttribute('aria-activedescendant');choices=[];
 }
 function highlight(){
  for(const [i,b] of choices.entries())b.setAttribute('aria-selected',String(i===cursor));
  if(choices.length)field.setAttribute('aria-activedescendant',choices[cursor].id);
 }
 async function suggest(){
  const token=++generation;
  choices=[];cursor=0;popup.replaceChildren();
  const add=(label,detail,fn)=>{
   const b=document.createElement('button');b.id='choice-'+choices.length;b.setAttribute('role','option');b.textContent=label;
   if(detail){const sub=document.createElement('small');sub.textContent=detail;b.append(sub)}
   b.onmousedown=e=>e.preventDefault();b.onclick=fn;popup.append(b);choices.push(b);
  };
  if(window.pcbFiles?.searchAssets){
   const terms=field.value.trim().split(/\s+/).map(normalize).filter(Boolean);
   if(!terms.length||busy)return hide();
   popup.hidden=true;
   field.setAttribute('aria-expanded','false');
   field.removeAttribute('aria-activedescendant');
   await new Promise(resolve=>setTimeout(resolve,120));
   const stale=()=>generation!==token||document.activeElement!==field||busy;
   if(stale())return;
   const note=document.createElement('small');
   try{
    const {rows,errors}=await pcbFiles.searchAssets();
    if(stale())return;
    const matches=rows.filter(row=>{
     const text=normalize(row.label+' '+row.directory+' '+row.path);
     return terms.every(t=>text.includes(t));
    }).sort((a,b)=>b.time-a.time);
    note.textContent=matches.length?'本地文件 · '+matches.length+' 项 · ↑ ↓ 选择，回车打开':'没有匹配的本地文件';
    if(errors.length){note.textContent+=' · 部分目录无法读取';note.title=errors.join('\n')}
    popup.append(note);
    for(const row of matches){
     add(row.label+' · '+row.name,row.directory+' · '+new Date(row.time).toLocaleString(),()=>{
      hide();field.blur();field.value='';pcbFiles.openAsset(row);
     });
    }
   }catch(e){
    if(stale())return;
    note.textContent='读取本地目录失败 · '+e;popup.append(note);
   }
   highlight();popup.hidden=false;field.setAttribute('aria-expanded','true');
   return;
  }
  if(!db||busy)return;
  cache??=read(db.transaction('catalog').objectStore('catalog').getAll());
  const rows=await cache;
  if(token!==generation||document.activeElement!==field)return;
  const terms=field.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  const matches=[];
  for(const row of rows){
   const keys=row.keywords||row.title.split(' / ');
   const text=normalize(row.title+' '+row.name);
   if(!terms.every(t=>text.includes(t)))continue;
   const rank=terms.reduce((n,t)=>n+Math.max(0,...keys.map(k=>normalize(k)===t?3:normalize(k).startsWith(t)?2:0)),0);
   matches.push({row,keys,rank});
  }
  matches.sort((a,b)=>b.rank-a.rank||b.row.time-a.row.time);
  const caption=document.createElement('small');
  caption.textContent=terms.length?(matches.length?'匹配 '+matches.length+' 张 · ↑ ↓ 选择，回车打开':'未找到本地图纸'):(matches.length?'最近打开':'暂无本地图纸');
  popup.append(caption);
  for(const {row} of matches.slice(0,6))add(row.title,row.name+' · '+row.count+' 个测点',()=>{hide();field.blur();select(row.id,true)});
  if(terms.length){
   const last=terms.at(-1);
   const keys=[...new Set(matches.flatMap(m=>m.keys).filter(k=>k&&normalize(k).includes(last)&&normalize(k)!==last))];
   for(const key of keys.slice(0,3))add('补全 · '+key,'',()=>{field.value=field.value.trimEnd().replace(/\S+$/,()=>key)+' ';field.focus();suggest()});
  }
  highlight();popup.hidden=false;field.setAttribute('aria-expanded','true');
 }
 field.onfocus=()=>{cache=null;suggest()};field.onclick=()=>{if(popup.hidden)suggest()};field.oninput=suggest;field.onblur=hide;
 field.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();hide();field.blur();return}
  if(!choices.length)return;
  if(e.key==='Enter'){e.preventDefault();choices[cursor].click()}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();cursor=(cursor+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;highlight();choices[cursor].scrollIntoView({block:'nearest'});
  }
 };
 window.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'&&!dialog.open&&!busy){e.preventDefault();field.focus();field.select()}});

 $('manageTab').onclick=()=>tab(false);$('makeTab').onclick=()=>tab(true);
 $('closeLibrary').onclick=()=>dialog.close();query.oninput=list;
 query.onkeydown=e=>{if(e.key==='Enter')$('drawings').querySelector('button')?.click()};
 $('viewDrawing').onclick=()=>{if(!busy)display(!viewing)};
 $('editCurrent').onclick=()=>{dialog.close();display(false)};
 $('loadArchive').onclick=()=>{dialog.close();$('openProject').click()};
 for(const button of dialog.querySelectorAll('[data-action]'))button.onclick=()=>{dialog.close();$(button.dataset.action).click()};
 display(false);
 const request=indexedDB.open('pcb-pad-local',2);
 request.onupgradeneeded=()=>{for(const key of ['draft','catalog','files'])if(!request.result.objectStoreNames.contains(key))request.result.createObjectStore(key)};
 request.onerror=failed;
 request.onsuccess=async()=>{
  db=request.result;
  if(dialog.open)list();
  if(active){save();return}
  try{
   const last=await get('draft','last');
   if(active||busy)return;
   if(last){await select(last,true);return}
   const old=await get('draft','current');
   if(old&&!active&&!busy){busy=true;try{await restore(old);newEntry(true);await commit();status('已将上次草稿加入本地图纸库')}finally{busy=false}}
  }catch{status('上次图纸未能恢复，请从图纸管理打开其他图纸')}
 };
})();
