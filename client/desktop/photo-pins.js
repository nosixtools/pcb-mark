'use strict';
// Repeated exposed leads in a photograph. A single bright component is never a pin.
const PhotoPins=(()=>{
 function scan(gray,w,h,vertical){
  const length=vertical?h:w,depth=vertical?w:h;
  const step=vertical?w:1,stride=vertical?1:w,rows=[];
  const line=new Uint8Array(length);
  for(let y=1;y<depth-1;y++){
   for(let x=0,k=y*stride;x<length;x++,k+=step)
    line[x]=(gray[k-stride]+2*gray[k]+gray[k+stride])>>2;
   for(const threshold of [88,112,138,166,196]){
    const peaks=[];
    for(let x=0;x<length;){
     if(line[x]<threshold){x++;continue}
     const start=x;
     while(x<length&&line[x]>=threshold)x++;
     peaks.push({center:(start+x-1)/2,width:x-start});
    }
    for(let i=0;i+5<peaks.length;i++){
     const a=peaks[i].center;
     let pitch=(peaks[i+3].center-a)/3;
     if(pitch<3.5||pitch>length/6)continue;
     let j=i;
     while(j<peaks.length){
      const p=peaks[j],n=j-i;
      if(p.width>pitch*.91||p.width<.13*pitch||Math.abs(p.center-a-pitch*n)>.29*pitch)break;
      if(n>=3)pitch=(p.center-a)/n;
      j++;
     }
     if(j-i<6)continue;
     const end=peaks[j-1].center;
     if(rows.length>=70000)throw Error("重复纹理过多，请缩小识别选区");
     rows.push({a,end,pitch,y,n:j-i});
     i=j-2;
    }
   }
  }
  const clusters=[];
  for(const r of rows.sort((a,b)=>b.n-a.n)){
   const c=clusters.find(c=>Math.abs(c.y-r.y)<2.5*c.pitch&&Math.abs(c.pitch-r.pitch)<.16*c.pitch&&Math.min(c.end,r.end)-Math.max(c.a,r.a)>.65*(r.end-r.a));
   if(c)c.votes.push(r);else if(clusters.length<500)clusters.push({...r,votes:[r]});
  }
  const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
  const lines=[];
  for(const c of clusters){
   const votes=c.votes.filter(r=>r.n>=c.n-2);
   if(new Set(votes.map(r=>r.y)).size<3)continue;
   const counts=new Map();
   for(const v of votes)counts.set(v.n,(counts.get(v.n)||0)+1);
   const n=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
   // A reflection can hide the last lead. Keep a longer supported run as
   // an alternative only if a matching opposite row is found later.
   for(const count of [n,n+1]){
    const matches=votes.filter(r=>r.n===count);
    if(matches.length<2)continue;
    const a=median(matches.map(r=>r.a)),end=median(matches.map(r=>r.end));
    const y=median(matches.map(r=>r.y)),pitch=(end-a)/(count-1);
    lines.push({a,end,n:count,y,pitch,votes:matches.length,vertical});
   }
  }
  return lines;
 }
 function pairs(lines){
  const found=[];
  for(const l of lines)for(const r of lines){
   if(r.y<=l.y||l.n!==r.n||Math.abs(r.pitch-l.pitch)>.13*l.pitch)continue;
   const span=l.end-l.a,d=r.y-l.y;
   if(d<span*.32||d>span*2.65||Math.abs(l.a+l.end-r.a-r.end)>Math.max(3*l.pitch,span*.32))continue;
   const a=(l.a+l.end+r.a+r.end)/4,b=(l.y+r.y)/2;
   found.push({l,r,x:l.vertical?b:a,y:l.vertical?a:b,d,span,score:l.n*Math.min(l.votes,r.votes)});
  }
  return found;
 }
 function detect(gray,w,h){
  const all=[...pairs(scan(gray,w,h,false)),...pairs(scan(gray,w,h,true))]
    .filter(p=>p.score>=42&&p.l.n>=8).sort((a,b)=>b.score-a.score);
  const groups=[];
  const get=(x,y)=>x>=0&&y>=0&&x<w&&y<h?gray[Math.round(y)*w+Math.round(x)]||0:0;
  function leads(r){
   const out=[];
   for(let i=0;i<r.n;i++){
    const step=r.pitch,center=r.a+i*step;
    const at=(a,b)=>r.vertical?get(b,a):get(a,b);
    let sx=0,sy=0,mass=0,peak=0;
    for(let b=r.y-Math.round(step*1.65);b<=r.y+step*1.65;b++){
     let best=0,loc=center;
     for(let a=Math.round(center-.32*step);a<=center+.32*step;a++){
      const v=(at(a,b)*2+at(a-1,b)+at(a+1,b))/4;
      const low=(at(a-step*.5,b)+at(a+step*.5,b))/2;
      const strength=Math.max(0,v-low-18)*Math.max(0,v-70)/(1+((a-center)/(.4*step))**2);
      if(strength>best){best=strength;loc=a}
     }
     const weight=best/(1+((b-r.y)/(step*1.2))**2);
     sx+=loc*weight;sy+=b*weight;mass+=weight;peak=Math.max(peak,best);
    }
    const a=mass?sx/mass:center,b=mass?sy/mass:r.y;
    // Center on a metal ridge rather than averaging two bright edges into a dark gap.
    let u=a,v=b,score=-Infinity;
    for(let da=-Math.floor(.23*step);da<=.23*step;da++)for(let db=-Math.floor(.36*step);db<=.36*step;db++){
     const x=Math.round(a)+da,y=Math.round(b)+db;
     if(Math.abs(x-center)>.44*step)continue;
     const light=(2*at(x,y)+at(x-1,y)+at(x+1,y))/4;
     const merit=light-2*da*da-1.5*db*db;
     if(merit>score){score=merit;u=x;v=y}
    }
    const x=r.vertical?v:u,y=r.vertical?u:v;
    const short=Math.max(2,Math.round(step*.51)),long=Math.round(step*1.65);
    out.push({x,y,side:r.side,w:r.vertical?long:short,h:r.vertical?short:long,weak:peak<1500||get(x,y)<145});
   }
   return out;
  }
  for(const p of all){
   if(groups.some(g=>Math.hypot(p.x-g.x,p.y-g.y)<.35*Math.min(p.span,g.span)))continue;
   const q=all.find(q=>p.l.vertical!==q.l.vertical&&Math.hypot(p.x-q.x,p.y-q.y)<.15*p.span&&
    q.span<p.d*1.06&&p.span<q.d*1.06&&Math.abs(q.l.pitch-p.l.pitch)<p.l.pitch*.18);
   // Exclude short connector rows and unpopulated land patterns from automatic photo mode.
   if(!q&&p.l.n<10)continue;
   let bright=0;
   for(let u=-4;u<=4;u++)for(let v=-4;v<=4;v++){
    const x=p.x+u*.07*(p.l.vertical?p.d:p.span),y=p.y+v*.07*(p.l.vertical?p.span:p.d);
    if(get(x,y)>145)bright++;
   }
   if(bright>20)continue;
   const rows=q?[p.l,p.r,q.l,q.r]:[p.l,p.r];
   rows.forEach((r,j)=>r.side=r.vertical?(j%2?'right':'left'):(j%2?'bottom':'top'));
   const pins=rows.flatMap(leads);
   if(pins.filter(pin=>pin.weak).length>pins.length*.18)continue;
   if(pins.length>1024||groups.length>=100)continue;
   groups.push({x:p.x,y:p.y,span:p.span,pins});
  }
  return groups;
 }
 function fromImage(im,opts){
  if(!['auto','photo','drawing'].includes(opts.mode))return null;
  if(opts.mode==='drawing'){opts.mode='auto';return null}
  const start=performance.now();
  const [left,top,w,h]=opts.roi||[0,0,im.width,im.height];
  if(w<=0||h<=0||w*h>24000000)throw Error('请缩小选区');
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(im,left,top,w,h,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h).data;
  c.width=c.height=1;
  if(opts.mode==='auto'){
   let flat=0,count=0;
   for(let i=w*4;i<data.length;i+=4*(1+Math.floor(w*h/48000))){
    const j=i-w*4;
    if(data[i]===data[j]&&data[i+1]===data[j+1]&&data[i+2]===data[j+2])flat++;
    count++;
   }
   if(flat>=count*.72)return null;
  }
  const gray=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=(77*data[4*i]+150*data[4*i+1]+29*data[4*i+2])>>8;
  const groups=detect(gray,w,h);
  const candidates=[];
  for(const group of groups){
   if(candidates.length+group.pins.length>5000)throw Error('候选过多，请缩小选区');
   const photoGroup=crypto.randomUUID();
   for(const pin of group.pins){
    const x=pin.x+left,y=pin.y+top;
    candidates.push({candidate_id:crypto.randomUUID(),x:x/im.width,y:y/im.height,source:'automatic',
     review_status:'pending',kind:'surface_pad',photoGroup,leadSide:pin.side,review_reasons:pin.weak?['low_contrast']:[],
     bbox_px:[Math.round(x-pin.w/2),Math.round(y-pin.h/2),pin.w,pin.h]});
   }
  }
  if(!candidates.length)throw Error('未找到成对的密集引脚。请用清晰正面原图，或在修正中改选「图纸焊盘」。原测点已保留');
  return {candidates,photo:true,message:'实物照片 · '+groups.length+' 个封装候选，橙色位置需复核。',elapsed_ms:performance.now()-start};
 }
 return {detect,fromImage};
})();
if(typeof module!=='undefined')module.exports=PhotoPins;
