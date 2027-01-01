'use strict';
(()=>{
 const brand=$('project_brand'),model=$('project_model');
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s._、,()/-]/g,'');
 const brands=[],models=[],lookup=new Map();
 for(const [name,aliases,items] of deviceCatalog){
  const keys=[name,...aliases].map(norm);
  const row={name,keys,hint:aliases[0]||'',count:items.length};
  brands.push(row);
  for(const key of keys)lookup.set(key,row);
  for(const [label,codes] of items)models.push({name:label,owner:row,keys:[label,...codes].map(norm),codes});
 }
 const board=$('project_board'),area=$('project_location');
 const repair=new Map();
 for(const [input,groups] of [[board,repairCatalog.boards],[area,repairCatalog.areas]]){
  const rows=[];
  for(const [hint,values] of Object.entries(groups)){
   for(const text of values.split('|')){
    const [name,aliases='']=text.split(':');
    const keys=aliases?aliases.split(' '):[];
    rows.push({name,keys:[name,...keys].map(norm),hint});
   }
  }
  repair.set(input,rows);
 }
 function preferredGroup(){
  const device=brand.value+' '+model.value;
  if(/thinkpad|thinkbook|latitude|xps|elitebook|probook|zbook|macbook|matebook|legion|拯救者|小新|笔记本|zenbook|戴尔|惠普|微星|神舟|机械革命/i.test(device))return '笔记本';
  if(/mp3|ipod|walkman|nw-|飞傲|fiio|山灵|海贝|hiby|艾巴索|ibasso|凯音|艾利和|astell|乐图|乐彼|爱国者|xduoo/i.test(device))return '播放器';
  if(/stm32|nucleo|arduino|esp32|esp8266|树莓派|pico|微雪|waveshare|开发板|正点原子|野火|乐鑫|raspberry|rp2040|adafruit|seeed|香橙派/i.test(device))return '开发板';
  if(/iphone|galaxy|pixel|oppo|vivo|一加|小米|红米|荣耀|华为|三星|realme/i.test(device))return '手机';
  return '通用';
 }
 const popup=document.createElement('div');
 popup.id='deviceSuggestions';popup.hidden=true;popup.setAttribute('role','listbox');
 document.body.append(popup);
 let replacing=false,field,selected=-1,results=[],history=[],writing=false,composing=false;
 function close(){
  if(field){
   field.setAttribute('aria-expanded','false');
   field.removeAttribute('aria-activedescendant');
  }
  field=null;popup.hidden=true;selected=-1;
 }
 function position(){
  if(!field)return;
  const box=field.getBoundingClientRect();
  popup.style.width=Math.min(innerWidth-24,Math.max(310,box.width))+'px';
  popup.style.left=Math.max(12,Math.min(box.left,innerWidth-popup.offsetWidth-12))+'px';
  popup.style.top=box.bottom+6+'px';
  popup.style.maxHeight=Math.min(332,innerHeight-box.bottom-20)+'px';
 }
 function fill(input,value){
  input.value=value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function choose(i){
  const row=results[i],target=field,forBrand=field===brand;
  close();writing=true;
  try{
   if(target!==model)fill(target,row.name);
   else{
    if(!brand.value.trim())fill(brand,row.owner.name);
    fill(model,row.name);
   }
  }finally{writing=false}
  if(forBrand){model.focus();model.select()}
 }
 function render(){
  if(!field||composing)return;
  const isBrand=field===brand,isModel=field===model,query=replacing?'':norm(field.value),key=norm(brand.value);
  const owner=lookup.get(key),seen=new Set(),groups=[[],[],[],[]];
  function match(row){
   if(isModel&&key&&(owner?row.owner!==owner:norm(row.owner.name)!==key))return;
   let score=3;
   if(query){
    score=row.keys.findIndex(k=>k===query)>=0?0:row.keys.some(k=>k.startsWith(query))?1:
     !isBrand&&(row.keys.some(k=>k.includes(query))||(isModel&&norm(row.owner.name+row.name).includes(query)))?2:-1;
    if(score<0)return;
   }
   if(isModel&&groups[score].length>=60)return;
   const id=(isModel?row.owner.name+'|':'')+norm(row.name);
   if(!seen.has(id)){groups[score].push(row);seen.add(id)}
  }
  if(repair.has(field)){
   const category=preferredGroup(),items=repair.get(field);
   const index=field===board?2:3;
   for(const {keywords=[]} of history){
    const [b,m]=keywords,name=keywords[index];
    if(!name)continue;
    if(key&&norm(b||'')!==key&&(!owner||lookup.get(norm(b||''))!==owner))continue;
    if(model.value&&norm(m||'')!==norm(model.value))continue;
    if(field===area&&board.value&&norm(keywords[2]||'')!==norm(board.value))continue;
    match({name,keys:[norm(name)],hint:'本机图库'});
   }
   for(const row of items)if(row.hint===category)match(row);
   for(const row of items)if(row.hint!==category)match(row);
  }else{
   for(const {keywords=[]} of history){
   const [b,m]=keywords;
   if(!b)continue;
   const known=lookup.get(norm(b)),custom=known||{name:b,keys:[norm(b)],hint:'本机图库'};
   if(isBrand)match(custom);
   else if(m)match({name:m,keys:[norm(m)],owner:custom,codes:[],local:true});
  }
  for(const row of isBrand?brands:models)match(row);
  }
  results=groups.flat().slice(0,isModel?60:Infinity);
  selected=-1;field.removeAttribute('aria-activedescendant');
  popup.replaceChildren();popup.hidden=!results.length;
  field.setAttribute('aria-expanded',String(!popup.hidden));
  if(popup.hidden)return;
  results.forEach((row,i)=>{
   const item=document.createElement('div'),title=document.createElement('span'),hint=document.createElement('small');
   item.id='deviceChoice'+i;item.setAttribute('role','option');
   title.textContent=row.name;
   hint.textContent=!isModel?[row.hint,row.count&&row.count+' 款'].filter(Boolean).join(' · '):
    [row.owner.name,row.local?'图库':row.codes.find(c=>query&&norm(c).includes(query))].filter(Boolean).join(' · ');
   item.append(title,hint);
   item.onclick=()=>choose(i);
   popup.append(item);
  });
  popup.scrollTop=0;position();
 }
 popup.onmousedown=e=>e.preventDefault();
 for(const input of [brand,model,board,area]){
  input.autocomplete='off';
  input.placeholder=input===brand?'搜索或填写品牌':input===model?'搜索或填写型号':input===board?'主板名称或板号':'测量区域或位置';
  for(const [attr,value] of Object.entries({role:'combobox','aria-controls':popup.id,'aria-expanded':'false','aria-autocomplete':'list'}))input.setAttribute(attr,value);
  input.addEventListener('focus',()=>{
   replacing=true;field=input;render();
   window.drawingLibrary?.suggestions().then(rows=>{
    history=rows.sort((a,b)=>b.time-a.time);
    if(field===input&&selected<0)render();
   }).catch(()=>{history=[]});
  });
  input.addEventListener('click',()=>{
   if(!composing&&(!field||popup.hidden)){replacing=true;field=input;render()}
  });
  input.addEventListener('blur',()=>{replacing=false;composing=false;close()});
  input.addEventListener('compositionstart',()=>{composing=true;close()});
  input.addEventListener('compositionend',()=>{composing=false;replacing=false;if(input===document.activeElement){field=input;render()}});
  input.addEventListener('input',()=>{replacing=false;if(!writing&&!composing&&input===document.activeElement){field=input;render()}});
  input.addEventListener('keydown',e=>{
   if(composing||e.isComposing)return;
   if(e.key==='Escape'){close();return}
   if(e.key==='Enter'&&field){
    e.preventDefault();
    if(selected>=0)choose(selected);else close();
    return;
   }
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   if(!field){replacing=true;field=input;render()}
   if(popup.hidden)return;
   e.preventDefault();
   popup.children[selected]?.removeAttribute('aria-selected');
   selected=selected<0?(e.key==='ArrowDown'?0:results.length-1):(selected+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;
   const item=popup.children[selected];
   item.setAttribute('aria-selected','true');input.setAttribute('aria-activedescendant',item.id);
   item.scrollIntoView({block:'nearest'});
  });
 }
 window.addEventListener('resize',position);
})();
