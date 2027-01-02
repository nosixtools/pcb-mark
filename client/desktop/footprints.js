'use strict';
// Pair equally spaced parallel rows, then merge perpendicular pairs with a shared center.
function footprintCandidates(points,W,H){
 const pads=points.filter(p=>p.bbox_px&&!p.group&&p.source==='automatic').map(p=>{
  const [,,w,h]=p.bbox_px;
  return {p,x:p.x*W,y:p.y*H,w,h};
 });
 // Restrict asymmetric patterns to isolated crops to avoid pairing neighbouring parts.
 if(pads.length===points.length&&[3,5].includes(pads.length)){
  for(const vertical of [true,false]){
   const list=pads.map(({x,y,w,h})=>vertical?{a:y,b:x,s:h,l:w}:{a:x,b:y,s:w,l:h});
   const {s,l}=list[0];
   if(l<s||list.some(t=>Math.abs(t.s-s)>.25*s||Math.abs(t.l-l)>.25*l))continue;
   const left=Math.min(...list.map(t=>t.b)),right=Math.max(...list.map(t=>t.b));
   const rows=[left,right].map(b=>list.filter(t=>Math.abs(t.b-b)<.3*s).map(t=>t.a).sort((a,b)=>a-b));
   const [a,b]=rows.sort((a,b)=>b.length-a.length);
   if(a.length+b.length!==list.length||a.length!==b.length+1)continue;
   const pitch=(a.at(-1)-a[0])/(a.length-1);
   if(pitch<s||pitch>5*s||right-left<Math.max(l*1.2,1.25*pitch)||right-left>5*pitch)continue;
   const mid=(a[0]+a.at(-1))/2;
   if(b.length===1?Math.abs(b[0]-mid)<pitch*.18:
      Math.max(Math.abs(a[1]-mid),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[2]))<pitch*.18)return [points.slice()];
  }
 }
 const pairs=[];
 for(const vertical of [false,true]){
  const list=pads.map(({p,x,y,w,h})=>vertical?{p,a:y,b:x,s:h,l:w}:{p,a:x,b:y,s:w,l:h})
   .filter(t=>t.l>=1.22*t.s).sort((a,b)=>a.a-b.a);
  const lines=[];
  for(const t of list){
   let row=lines.find(r=>Math.abs(r.b-t.b)<t.s*.32&&Math.abs(r.s-t.s)<t.s*.25&&Math.abs(r.l-t.l)<t.l*.25);
   if(!row){row={...t,items:[]};lines.push(row)}
   row.items.push(t);
  }
  const runs=[];
  for(const row of lines){
   const a=row.items;
   for(let i=0;i+2<a.length;i++){
    const pitch=a[i+1].a-a[i].a;
    if(pitch<a[i].s||pitch>a[i].s*4.5)continue;
    let j=i+2;
    while(j<a.length&&Math.abs(a[j].a-a[j-1].a-pitch)<pitch*.16)j++;
    if(j-i<3)continue;
    runs.push({...a[i],pitch,items:a.slice(i,j),mid:(a[i].a+a[j-1].a)/2});i=j-2;
   }
  }
  for(let i=0;i<runs.length;i++)for(const r of runs.slice(i+1)){
   const l=runs[i],d=Math.abs(l.b-r.b),t=l.pitch;
   if(l.items.length!==r.items.length||Math.abs(l.mid-r.mid)>.28*t||Math.abs(t-r.pitch)>.14*t||
      Math.abs(l.l-r.l)>l.l*.12||d<1.15*l.l||d>Math.max(12,l.items.length*1.8)*t)continue;
   const b=(l.b+r.b)/2;
   pairs.push({vertical,x:vertical?b:l.mid,y:vertical?l.mid:b,t,d,items:[...l.items,...r.items].map(v=>v.p)});
  }
 }
 const used=new Set(),groups=[];
 for(const p of pairs.sort((a,b)=>b.items.length-a.items.length||a.d-b.d)){
  if(p.items.some(v=>used.has(v)))continue;
  const other=pairs.find(q=>q.vertical!==p.vertical&&Math.hypot(p.x-q.x,p.y-q.y)<.55*p.t&&Math.abs(q.t-p.t)<.2*p.t&&!q.items.some(v=>used.has(v)));
  const group=other?p.items.concat(other.items):p.items;
  // Centre thermal land must actually be present, not inferred from pin count.
  const dx=(p.vertical?p.d:other?.d||p.t*p.items.length/2)/2;
  const dy=(p.vertical?other?.d||p.t*p.items.length/2:p.d)/2;
  const center=pads.filter(a=>!used.has(a.p)&&!group.includes(a.p)&&
    Math.abs(a.x-p.x)<p.t*.42&&Math.abs(a.y-p.y)<p.t*.42&&
    Math.min(a.w,a.h)>p.t*1.25&&a.w<dx*1.9&&a.h<dy*1.9);
  if(center.length===1){
   center[0].p.thermalPad=true;group.push(center[0].p);
  }
  group.forEach(v=>used.add(v));groups.push(group);
 }
 groups.push(...arrayGroups(pads.filter(a=>!used.has(a.p))));
 return groups;
}

// Group nearly square contacts in a regular lattice. Use observed centres only:
// missing balls remain missing, and no hidden pin or body dimensions are inferred.
function arrayGroups(pads){
 const dots=pads.filter(a=>Math.max(a.w,a.h)<=1.28*Math.min(a.w,a.h)&&Math.min(a.w,a.h)>=3);
 const groups=[],seen=new Set();
 if(dots.length<9)return groups;
 const size=dots.map(a=>a.w).sort((a,b)=>a-b)[dots.length>>1]*3;
 const grid=new Map();
 for(const p of dots){
  const k=Math.floor(p.x/size)+':'+Math.floor(p.y/size);
  if(!grid.has(k))grid.set(k,[]);
  grid.get(k).push(p);
 }
 for(const p of dots){
  if(seen.has(p))continue;
  const stack=[p],block=[];seen.add(p);
  while(stack.length){
   const a=stack.pop();block.push(a);
   const x=Math.floor(a.x/size),y=Math.floor(a.y/size);
   for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
    for(const b of grid.get(i+':'+j)||[]){
     if(seen.has(b)||Math.abs(a.w-b.w)>.25*p.w||Math.abs(a.h-b.h)>.25*p.h)continue;
     const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y);
     if(Math.min(dx,dy)>.34*p.w||Math.max(dx,dy)>Math.min(size,2.65*p.w))continue;
     seen.add(b);stack.push(b);
    }
   }
  }
  if(block.length<9)continue;
  function axis(key){
   const values=block.map(a=>a[key]).sort((a,b)=>a-b),lines=[];
   for(const v of values)if(!lines.length||v-lines.at(-1)>.45*p.w)lines.push(v);
   const pitch=(lines.at(-1)-lines[0])/(lines.length-1);
   if(lines.length<3||pitch<p.w||lines.some((v,i)=>Math.abs(v-lines[0]-i*pitch)>.18*pitch))return null;
   return {n:lines.length,pitch,index:v=>Math.round((v-lines[0])/pitch)};
  }
  const x=axis('x'),y=axis('y');
  if(!x||!y||Math.abs(x.pitch-y.pitch)>.18*x.pitch||block.length<x.n*y.n*.72)continue;
  if(new Set(block.map(a=>x.index(a.x)+':'+y.index(a.y))).size!==block.length)continue;
  for(const a of block)a.p.padGrid=[x.n,y.n];
  groups.push(block.map(a=>a.p));
 }
 return groups;
}
const ChipPackages=(()=>{
 const data=typeof module!=='undefined'?require('./package-index.js'):PackageIndex;
 const byCount=new Map();
 for(const row of data){
  if(!byCount.has(row[1]))byCount.set(row[1],[]);
  byCount.get(row[1]).push(row);
 }
 function candidates(ps){
  const pins=ps.filter(p=>!p.thermalPad),n=pins.length;
  const ep=n!==ps.length,grid=pins[0]?.padGrid;
  const photo=pins.some(p=>p.photoGroup);
  const wide=pins.filter(p=>p.bbox_px?.[2]>p.bbox_px?.[3]).length;
  const quad=wide>0&&wide<n;
  const family=[3,5].includes(n)&&!ep&&!quad?'SOT':grid?'BGA / LGA':quad?(ep?'QFN':photo?'QFP':'QFP / QFN'):(ep?'DFN':photo?'SOP':'SOP / DFN');
  const options=[];
  for(const row of byCount.get(n)||[]){
   const [type,,pitch,x,y,bw,bh,hasEP,span]=row;
   if(ep&&!hasEP)continue;
   if(grid){
    if(!/GA$|WLP|WLCSP/.test(type)||x&&!(x===grid[0]&&y===grid[1]||y===grid[0]&&x===grid[1]))continue;
   }else if(quad){
    if(!/QFP$|QFN$/.test(type)||photo&&type.endsWith('QFN'))continue;
   }else if(/QFP$|QFN$|GA$|WLP|WLCSP/.test(type)||photo&&type.endsWith('DFN'))continue;
   const desc=[type+'-'+n,hasEP?'EP':'',bw?bw+'×'+bh+' mm':'',pitch?'脚距 '+pitch+' mm':'',span?'排距 '+span+' mm':''].filter(Boolean).join(' · ');
   options.push(desc);
  }
  if(!ep&&!grid&&!quad&&[3,5,6,8].includes(n)){
   for(const name of ['SOT-23','TSOT-23','SC-70'])options.push(n===3?name:name+'-'+n);
  }
  return {family,n,ep,grid,options};
 }
 return {candidates};
})();
if(typeof module!=='undefined')module.exports=Object.assign(footprintCandidates,{ChipPackages});
