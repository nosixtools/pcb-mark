/* Plain-text BVRAW_FORMAT_3 import. Coordinates retain their original units. */
(function(root){
'use strict';
function parse(text){
 if(typeof text!=='string'||text.length>8*1024*1024||text.includes('\0'))throw Error('BVR3 文件无效或超过 8 MB');
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
 const first=lines.findIndex(l=>l.trim());
 if(first<0||lines[first].trim()!=='BVRAW_FORMAT_3')throw Error('仅支持明文 BVRAW_FORMAT_3 文件');
 const parts=[],pins=[],outlines=[],segments=[],warnings=new Set();let part=null,pin=null;
 const numbers=(s,n)=>{const a=s.trim().split(/\s+/).map(Number);if(a.length!==n||a.some(v=>!Number.isFinite(v)||Math.abs(v)>1e9))throw Error('坐标或尺寸无效');return a;};
 const side=s=>{if(!['T','B','O'].includes(s))throw Error('板面必须为 T、B 或 O');return s;};
 for(let i=first+1;i<lines.length;i++){
  const line=lines[i].trim();if(!line||line.startsWith('#'))continue;
  const match=line.match(/^(\S+)(?:\s+(.*))?$/),key=match[1],value=match[2]||'';
  try{
   if(key==='PART_NAME'){
    if(part||pin||!value)throw Error('元件结构不完整');
    part={name:value,side:'T',origin:[0,0],mount:'',fields:{},index:parts.length};
   }else if(key==='PART_END'){
    if(!part||pin)throw Error('元件结束位置无效');parts.push(part);part=null;
   }else if(key==='PIN_END'){
    if(!part||!pin||!pin.origin)throw Error('焊盘缺少坐标或所属元件');
    pin.part_index=part.index;pin.part_name=part.name;pin.side=pin.side||part.side;
    pin.position=pin.origin.map((v,j)=>v+part.origin[j]);
    if(pin.position.some(v=>Math.abs(v)>1e9))throw Error('焊盘坐标超出范围');
    pins.push(pin);pin=null;if(pins.length>5000)throw Error('单次最多导入 5000 个原始焊盘');
   }else if(key.startsWith('PIN_')){
    if(!part)throw Error('焊盘必须位于元件内部');
    if(key==='PIN_ID'&&pin)throw Error('缺少 PIN_END');
    pin=pin||{id:'',number:'',name:'',radius:0,net:'',comment:'',fields:{}};
    pin.fields[key]=value;
    if(key==='PIN_ID')pin.id=value;
    else if(key==='PIN_NUMBER')pin.number=value;
    else if(key==='PIN_NAME')pin.name=value;
    else if(key==='PIN_SIDE')pin.side=side(value);
    else if(key==='PIN_ORIGIN')pin.origin=numbers(value,2);
    else if(key==='PIN_RADIUS'){pin.radius=numbers(value,1)[0];if(pin.radius<0)throw Error('焊盘半径不能为负');}
    else if(key==='PIN_NET')pin.net=value;
    else if(key==='PIN_COMMENT')pin.comment=value;
    else if(!['PIN_TYPE','PIN_OUTLINE_RELATIVE'].includes(key))warnings.add(key);
    if(key==='PIN_OUTLINE_RELATIVE')warnings.add('自定义焊盘外形保留原文，显示采用圆形');
   }else if(key.startsWith('PART_')){
    if(!part||pin)throw Error('元件字段位置无效');part.fields[key]=value;
    if(key==='PART_SIDE')part.side=side(value);
    else if(key==='PART_ORIGIN')part.origin=numbers(value,2);
    else if(key==='PART_MOUNT')part.mount=value;
    else warnings.add(key);
   }else if(key==='OUTLINE_POINTS'||key==='OUTLINE_SEGMENTED'){
    const tokens=value.trim().split(/\s+/),stride=key==='OUTLINE_POINTS'?2:4;
    if(!value||tokens.length%stride||tokens.length>40000)throw Error('板框坐标无效');
    const a=numbers(value,tokens.length),points=[];
    for(let j=0;j<a.length;j+=2)points.push(a.slice(j,j+2));
    if(stride===2)outlines.push(points);else for(let j=0;j<points.length;j+=2)segments.push(points.slice(j,j+2));
   }else warnings.add(key);
  }catch(e){throw Error('第 '+(i+1)+' 行：'+e.message);}
 }
 if(part||pin)throw Error('文件不完整，缺少 PART_END 或 PIN_END');
 if(!pins.length)throw Error('BVR3 中没有可导入的焊盘');
 return {format:'BVRAW_FORMAT_3',parts,pins,outlines,segments,warnings:[...warnings]};
}
function layout(board){
 const coords=[...board.outlines.flat(),...board.segments.flat()];
 for(const p of board.pins){const [x,y]=p.position;coords.push([x-p.radius,y-p.radius],[x+p.radius,y+p.radius]);}
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const [x,y] of coords){minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);}
 const dx=Math.max(1,maxX-minX),dy=Math.max(1,maxY-minY),scale=Math.min(1100/dx,1300/dy);
 const panelWidth=Math.ceil(dx*scale)+96,height=Math.ceil(dy*scale)+110,width=panelWidth*2;
 // Both sides use a shared top-view coordinate orientation; no implicit mirror.
 const project=(pos,side)=>[(side==='B'?panelWidth:0)+48+(pos[0]-minX)*scale,65+(maxY-pos[1])*scale];
 const points=[];
 board.pins.forEach((p,i)=>{for(const side of p.side==='O'?['T','B']:[p.side]){
  const [x,y]=project(p.position,side),label=(p.id||p.part_name+'-'+(p.number||p.name||i+1)).slice(0,80);
  points.push({id:'bvr3-'+i+'-'+side,label,x:x/width,y:y/height,source:'bvr3',review_status:'confirmed',
   side,group:p.part_name+'@'+side,group_order:i+1,component:p.part_name,part_index:p.part_index,
   pin_id:p.id,pin_number:p.number,pin_name:p.name,net:p.net,comment:p.comment,
   board_position:p.position,original_side:p.side,radius:p.radius,source_pin_index:i});
 }});
 return {width,height,panelWidth,scale,project,points,transform:{minX,maxY,scale,panel_width:panelWidth,padding_x:48,padding_y:65,y_axis:'up',bottom_mirrored:false}};
}
const api={parse,layout};root.BVR3=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
