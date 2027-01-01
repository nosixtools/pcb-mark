'use strict';
// Pair equally spaced parallel rows, then merge perpendicular pairs with a shared center.
function footprintCandidates(points,W,H){
 const pads=points.filter(p=>p.bbox_px&&!p.group&&p.source==='automatic').map(p=>{
  const [,,w,h]=p.bbox_px;
  return {p,x:p.x*W,y:p.y*H,w,h};
 });
 const pairs=[];
 for(const vertical of [false,true]){
  const list=pads.map(({p,x,y,w,h})=>vertical?{p,a:y,b:x,s:h,l:w}:{p,a:x,b:y,s:w,l:h})
   .filter(t=>t.l>=1.45*t.s).sort((a,b)=>a.a-b.a);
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
    if(pitch<a[i].s||pitch>a[i].s*3.8)continue;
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
  group.forEach(v=>used.add(v));groups.push(group);
 }
 return groups;
}
if(typeof module!=='undefined')module.exports=footprintCandidates;
