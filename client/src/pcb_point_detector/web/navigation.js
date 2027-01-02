/* Geometric navigation and measurement order; no inferred electrical pin numbers. */
(function(root){
'use strict';
const xy=(p,w,h)=>[p.x*w,p.y*h];
function localOrder(points,w,h,startId){
 if(!points.length)return [];
 const remaining=[...points];
 let first=remaining.findIndex(p=>p.id===startId);
 if(first<0)first=remaining.reduce((best,p,i)=>p.y<remaining[best].y-1e-6||(Math.abs(p.y-remaining[best].y)<1e-6&&p.x<remaining[best].x)?i:best,0);
 const result=[remaining.splice(first,1)[0]];
 while(remaining.length){const current=result[result.length-1],a=xy(current,w,h);let best=0,dist=Infinity;
 remaining.forEach((p,i)=>{const b=xy(p,w,h),d=(b[0]-a[0])**2+(b[1]-a[1])**2;if(d<dist){dist=d;best=i;}});
 result.push(remaining.splice(best,1)[0]);}
 return result;
}
function perimeterOrder(points,w,h,clockwise=true,startId){
 if(points.length<2)return [...points];
 const coords=points.map(p=>xy(p,w,h));const cx=(Math.min(...coords.map(p=>p[0]))+Math.max(...coords.map(p=>p[0])))/2,cy=(Math.min(...coords.map(p=>p[1]))+Math.max(...coords.map(p=>p[1])))/2;
 // Canvas y grows downwards. Angle increases clockwise. Start at top-left corner.
 const start=-3*Math.PI/4,turn=Math.PI*2;
 const sorted=[...points].sort((a,b)=>{
 const angle=p=>{const [x,y]=xy(p,w,h);return ((clockwise?Math.atan2(y-cy,x-cx)-start:start-Math.atan2(y-cy,x-cx))+turn)%turn;};
 return angle(a)-angle(b)||a.id.localeCompare(b.id);});
 const i=sorted.findIndex(p=>p.id===startId);return i>0?[...sorted.slice(i),...sorted.slice(0,i)]:sorted;
}
function neighbor(points,currentId,key,w,h,lockGroup=true){
 const current=points.find(p=>p.id===currentId);if(!current)return points[0]||null;
 const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[key];if(!direction)return null;
 let best=null,bestScore=Infinity;
 for(const p of points){if(p.id===current.id||lockGroup&&current.group&&p.group!==current.group)continue;
 const dx=(p.x-current.x)*w,dy=(p.y-current.y)*h;
 const forward=dx*direction[0]+dy*direction[1],cross=Math.abs(dx*direction[1]-dy*direction[0]);
 if(forward<=.5||cross>forward*1.5)continue;
 const score=Math.hypot(dx,dy)+cross*3;
 if(score<bestScore){bestScore=score;best=p;}}
 return best;
}
// Compare each pad with the row anchor so small offsets cannot chain into another row.
function rowOrder(points,w,h){
 const list=[...points].sort((a,b)=>a.y-b.y||a.x-b.x);
 const rows=[];
 for(const p of list){
  const anchor=rows.at(-1)?.[0];
  const height=q=>q.bbox_px?.[3]||Math.max(3,h*.006);
  if(!anchor||(p.y-anchor.y)*h>Math.max(1,Math.min(height(anchor),height(p))*.45))rows.push([p]);
  else rows.at(-1).push(p);
 }
 return rows.flatMap(row=>row.sort((a,b)=>a.x-b.x||a.y-b.y));
}
const api={rowOrder,localOrder,perimeterOrder,neighbor};root.PadNavigation=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
