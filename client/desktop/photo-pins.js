'use strict';
// Repeated exposed leads in a photograph. A single bright component is never a pin.
const PhotoPins=(()=>{
 function scan(gray,w,h,vertical,short){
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
    // Short rows must be isolated on both ends. A matching opposite row
    // and a neutral package body are checked separately before accepting.
    if(threshold>=112&&threshold<=166)for(let i=0;i+2<peaks.length;i++){
     const a=peaks[i].center;
     let pitch=(peaks[i+2].center-a)/2;
     if(pitch<5||pitch>length/2.3||pitch>depth/2.5)continue;
     const continues=(p,x)=>p&&Math.abs(p.center-x)<pitch*.23&&p.width<pitch*.85;
     if(continues(peaks[i-1],a-pitch))continue;
     let n=0;
     for(;n<10&&i+n<peaks.length;n++){
      const p=peaks[i+n];
      if(p.width<.18*pitch||p.width>.79*pitch||Math.abs(p.center-a-n*pitch)>.21*pitch||
         (n&&line[Math.round(a+(n-.5)*pitch)]>threshold-16))break;
      if(n>=2)pitch=(p.center-a)/n;
     }
     if(n<3||n>9||continues(peaks[i+n],a+n*pitch))continue;
     const end=peaks[i+n-1].center;
     if(short.length<60000)short.push({a,end,pitch,y,vertical,n});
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
 function shortPairs(samples){
  const buckets=new Map();
  for(const r of samples){
   const key=r.n+(r.vertical?10:0);
   if(!buckets.has(key))buckets.set(key,[]);
   const bins=buckets.get(key);
   const c=bins.find(c=>r.y-c.last<r.pitch*.55&&r.y-c.y<r.pitch*1.6&&
    Math.abs(c.a-r.a)<r.pitch*.26&&Math.abs(c.end-r.end)<r.pitch*.26);
   if(c){c.last=r.y;c.list.push(r)}
   else if(bins.length<1200)bins.push({...r,last:r.y,list:[r]});
  }
  const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
  const rows=[];
  for(const bins of buckets.values())for(const c of bins){
   const votes=new Set(c.list.map(t=>t.y)).size;
   if(votes<Math.max(3,c.pitch*(c.n===3 ? .5:.25)))continue;
   const a=median(c.list.map(t=>t.a)),end=median(c.list.map(t=>t.end));
   rows.push({a,end,pitch:(end-a)/(c.n-1),y:median(c.list.map(t=>t.y)),n:c.n,vertical:c.vertical,votes});
  }
  return [false,true].flatMap(v=>pairs(rows.filter(r=>r.vertical===v))).filter(p=>{
   const pitch=(p.l.pitch+p.r.pitch)/2;
   return p.d>(p.l.n===3?2.5:3.15)*pitch&&p.d<(p.l.n<=4?6.6:13)*pitch&&Math.abs(p.l.a-p.r.a)<pitch*.55&&
    Math.abs(p.l.end-p.r.end)<pitch*.55;
  }).sort((a,b)=>b.score-a.score);
 }
 function detect(gray,w,h,rgba){
  const short=[];
  const all=[...pairs(scan(gray,w,h,false,short)),...pairs(scan(gray,w,h,true,short))]
    .filter(p=>p.score>=42&&p.l.n>=8).sort((a,b)=>b.score-a.score);
  const groups=[];
  const get=(x,y)=>x>=0&&y>=0&&x<w&&y<h?gray[Math.round(y)*w+Math.round(x)]||0:0;
  function leads(r){
   const out=[];
   for(let i=0;i<r.n;i++){
    const step=r.pitch,center=r.a+i*step;
    const at=(a,b)=>r.vertical?get(b,a):get(a,b);
    let sx=0,sy=0,mass=0,peak=0;
    const radius=step*(r.n<10 ? .58:1.65);
    for(let b=r.y-Math.round(radius);b<=r.y+radius;b++){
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
  const small=shortPairs(short);
  for(const p of small){
   const pitch=(p.l.pitch+p.r.pitch)/2;
   if(groups.some(g=>Math.hypot(p.x-g.x,p.y-g.y)<Math.max(pitch*2,g.span*.4)))continue;
   // Confirm a dark, relatively uniform moulded package between both rows.
   // A bare blue/green solder mask can be just as dark as the package.
   let body=0;
   for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const x=Math.round(p.x+i*.069*(p.l.vertical?p.d:p.span));
    const y=Math.round(p.y+j*.069*(p.l.vertical?p.span:p.d));
    const k=(y*w+x)*4;
    if(get(x,y)>104)continue;
    if(rgba&&Math.max(rgba[k],rgba[k+1],rgba[k+2])-Math.min(rgba[k],rgba[k+1],rgba[k+2])>23)continue;
    body++;
   }
   if(body<71)continue;
   p.l.side=p.l.vertical?'left':'top';p.r.side=p.l.vertical?'right':'bottom';
   const pins=[...leads(p.l),...leads(p.r)];
   if(pins.some(pin=>pin.weak))continue;
   if(groups.length>=100)break;
   groups.push({x:p.x,y:p.y,span:p.span,pins});
  }
  return groups;
 }
 // Pair regular runs, filtering the wider mounting clips by width.
 function runs(mask,w,h,vert,min){
  const rows=[],W=vert?h:w,H=vert?w:h;
  for(let y=0;y<H;y++){
   const dots=[];let start=-1;
   for(let i=0;i<=W;i++){
    if(i<W&&mask[vert?i*w+y:y*w+i]){if(start<0)start=i;continue}
    if(start<0)continue;
    dots.push({x:(start+i-1)/2,d:i-start});start=-1;
   }
   for(let i=0;i+min<=dots.length;i++){
    const a=dots[i];let pitch=dots[i+1].x-a.x;
    if(pitch<3||a.d>pitch*.65)continue;
    let j=i+1;
    for(;j<dots.length;j++){
     const b=dots[j];
     if(b.d>pitch*.65||Math.abs(b.x-a.x-(j-i)*pitch)>Math.max(1.3,pitch*.21))break;
     pitch=(b.x-a.x)/(j-i);
    }
    if(j-i<min)continue;
    rows.push({y,x:a.x,end:dots[j-1].x,n:j-i,pitch});i=j-2;
    if(rows.length>6000)return [];
   }
  }
  return rows;
 }
 function sockets(mask,w,h,manual){
  const out=[];
  for(const vert of [false,true]){
   const lines=runs(mask,w,h,vert,manual?3:5),pairs=[];
   for(let i=0;i<lines.length;i++){
    const a=lines[i],t=a.pitch;
    for(let j=i+1;j<lines.length;j++){
     const b=lines[j],d=(b.y-a.y)/t;
     if(d>4.3)break;
     if(d<1.6||b.n!==a.n||Math.max(Math.abs(a.x-b.x),Math.abs(a.end-b.end))>t*.28)continue;
     pairs.push({a,b,score:a.n*10-Math.abs(d-3.3)});
     if(pairs.length>10000)return [];
    }
   }
   const occupied=[];
   for(const {a,b} of pairs.sort((u,v)=>v.score-u.score)){
    const t=a.pitch;
    if(occupied.some(r=>a.x<r.b.end+t&&a.end>r.a.x-t&&a.y<r.b.y+t&&b.y>r.a.y-t))continue;
    occupied.push({a,b});
    const pins=[];
    for(const row of [a,b])for(let i=0;i<row.n;i++){
     const along=Math.round(row.x+i*row.pitch),across=row.y,s=Math.max(1,Math.round(t*.38)),l=Math.round(t*.83);
     pins.push(vert?{x:across,y:along,w:l,h:s,side:row===a?'left':'right'}:
      {x:along,y:across,w:s,h:l,side:row===a?'top':'bottom'});
    }
    out.push({pins,kind:'socket'});
   }
  }
  return out;
 }
 // Fit alternating half-pitch rows and verify each individual highlight.
 function stagger(gray,w,h){
  const lines=runs(Uint8Array.from(gray,v=>v>=145?1:0),w,h,false,4).filter(l=>l.pitch>=6);
  const out=[],mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  for(const seed of lines.sort((a,b)=>b.n-a.n)){
   const t=seed.pitch/2;
   if(out.some(g=>seed.y>=g.top-t&&seed.y<=g.bottom+t&&seed.x<=g.right+t&&seed.end>=g.left-t))continue;
   const matching=lines.filter(r=>{
    const j=Math.round((r.y-seed.y)/t),i=Math.round((r.x-seed.x)/t);
    return !((i+j)%2)&&Math.abs(r.pitch/2-t)<.09*t&&Math.abs(r.y-seed.y-j*t)<.38*t&&
     Math.abs(r.x-seed.x-i*t)<.34*t&&r.x>=seed.x-t*2.5&&r.end<=seed.end+t*2.5;
   });
   const rows=new Map();
   for(const r of matching){
    const j=Math.round((r.y-seed.y)/t);
    if(!rows.has(j))rows.set(j,[]);
    rows.get(j).push(r);
   }
   if(rows.size<5)continue;
   const ids=[...rows.keys()].sort((a,b)=>a-b);
   if(ids.at(-1)-ids[0]+1>rows.size*1.45)continue;
   const pitch=mean(matching.map(r=>r.pitch/2));
   const x0=mean(matching.map(r=>r.x-Math.round((r.x-seed.x)/pitch)*pitch));
   const y0=mean(ids.map(j=>mean(rows.get(j).map(r=>r.y))-j*pitch));
   const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
   const center=median(matching.map(r=>(r.x+r.end)/2));
   const half=median(matching.map(r=>(r.end-r.x)/2))+1.35*pitch;
   const lo=Math.round((Math.min(...matching.map(r=>r.x))-x0)/pitch);
   const hi=Math.round((Math.max(...matching.map(r=>r.end))-x0)/pitch);
   const pins=[],radius=Math.max(2,Math.round(.39*pitch)),d=Math.round(pitch*.58);
   for(let j=ids[0]-1;j<=ids.at(-1)+1;j++){
    const line=[];
    for(let i=lo-1;i<=hi+1;i++){
     if((i+j)%2||Math.abs(x0+i*pitch-center)>half)continue;
     const x=Math.round(x0+i*pitch),y=Math.round(y0+j*pitch);
     if(x<radius||x>=w-radius||y<radius||y>=h-radius)continue;
     let peak=0,count=0,shade=0;
     for(let v=-radius;v<=radius;v++)for(let u=-radius;u<=radius;u++){
      const value=gray[(y+v)*w+x+u];
      if(u*u+v*v<=radius*radius){peak=Math.max(peak,value);if(value>105)count++}
      else shade+=value;
     }
     if(peak<120||count<.14*radius*radius||shade>155*radius*radius)continue;
     line.push({x,y,w:d,h:d,weak:peak<165});
    }
    if(line.length>=Math.max(3,seed.n*.55)&&((j>ids[0]&&j<ids.at(-1))||line.length>=seed.n*.65))pins.push(...line);
   }
   if(pins.length>=20&&pins.length<=5000)out.push({pins,kind:'stagger',top:pins[0].y,bottom:pins.at(-1).y,
    left:Math.min(...pins.map(p=>p.x)),right:Math.max(...pins.map(p=>p.x))});
  }
  return out;
 }
 // For tightly cropped, irregular battery contacts use the metal itself, not a pitch template.
 function smallContacts(gold,w,h){
  const pins=[],stack=[];
  for(let i=0;i<gold.length;i++){
   if(!gold[i])continue;
   let x0=w,y0=h,x1=0,y1=0,n=0;
   stack.push(i);gold[i]=0;
   while(stack.length){
    const j=stack.pop(),x=j%w,y=Math.floor(j/w);
    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);n++;
    for(const k of [j-w,j+w,x?j-1:-1,x<w-1?j+1:-1]){
     if(gold[k]){gold[k]=0;stack.push(k)}
    }
   }
   const W=x1-x0+1,H=y1-y0+1;
   if(n<Math.max(5,w*h*.006)||n<W*H*.36||W<2||H<2||W>.9*w||H>.9*h)continue;
   pins.push({x:(x0+x1)/2,y:(y0+y1)/2,w:W,h:H,area:n,weak:true});
  }
  const largest=Math.max(0,...pins.map(p=>p.area));
  const visible=pins.filter(p=>p.area>=largest*.09);
  return visible.length>=2&&visible.length<=16?[{pins:visible,kind:'battery'}]:[];
 }
 function contacts(gray,data,w,h,mode){
  const gold=new Uint8Array(gray.length);
  for(let i=0;i<gray.length;i++){
   const j=i*4;
   gold[i]=data[j]>95&&data[j]-data[j+2]>30&&data[j+1]-data[j+2]>9?1:0;
  }
  if(mode==='battery')return smallContacts(gold,w,h);
  return [...(mode==='stagger'?[]:sockets(gold,w,h,mode==='socket')),...(mode==='socket'?[]:stagger(gray,w,h))];
 }
 function fromImage(im,opts){
  if(!['auto','photo','drawing','socket','stagger','battery'].includes(opts.mode))return null;
  if(opts.mode==='drawing'){opts.mode='auto';return null}
  const start=performance.now();
  const [left,top,w,h]=opts.roi||[0,0,im.width,im.height];
  if(w<=0||h<=0||w*h>24000000)throw Error('请缩小选区');
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(im,left,top,w,h,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h).data;
  c.width=c.height=1;
  if(opts.mode==='auto'&&typeof MapReadings!=='undefined'){
   const labels=MapReadings.scan(data,w,h);
   if(labels.length&&labels.length<=5000){
    const candidates=labels.map(({x,y,d,box,text})=>({
     candidate_id:crypto.randomUUID(),x:(left+x)/im.width,y:(top+y)/im.height,
     bbox_px:[Math.round(x+left-d/2),Math.round(y+top-d/2),d,d],
     source:'automatic',review_status:'pending',kind:'surface_pad',roundPad:true,review_reasons:[],
     mapReading:box?{text,box:[box[0]+left,box[1]+top,box[2],box[3]]}:undefined
    }));
    return {candidates,photo:true,message:'带值点位图 · 请核对图中读数和单位',elapsed_ms:performance.now()-start};
   }
  }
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
  const special=['socket','stagger','battery'].includes(opts.mode);
  const groups=opts.mode==='photo'?[]:contacts(gray,data,w,h,opts.mode);
  if(!special){
   for(const chip of detect(gray,w,h,data)){
    const clashes=groups.filter(g=>g.pins.some(p=>chip.pins.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<Math.max(p.w,p.h)*2)));
    if(clashes.some(g=>g.pins.length>=chip.pins.length||g.kind==='stagger'))continue;
    for(const g of clashes)groups.splice(groups.indexOf(g),1);
    groups.push(chip);
   }
  }
  const candidates=[];
  for(const group of groups){
   if(candidates.length+group.pins.length>5000)throw Error('候选过多，请缩小选区');
   const photoGroup=crypto.randomUUID();
   for(const pin of group.pins){
    const x=pin.x+left,y=pin.y+top;
    candidates.push({candidate_id:crypto.randomUUID(),x:x/im.width,y:y/im.height,source:'automatic',
     review_status:'pending',kind:'surface_pad',photoGroup,contactKind:group.kind,roundPad:group.kind==='stagger',leadSide:pin.side,review_reasons:pin.weak?['low_contrast']:[],
     bbox_px:[Math.round(x-pin.w/2),Math.round(y-pin.h/2),pin.w,pin.h]});
   }
  }
  if(!candidates.length&&opts.mode==='battery')throw Error('请紧贴电池座内部金色触点框选，避开外框和卡扣');
  if(!candidates.length&&special)throw Error('请紧贴一个座子或圆点阵列框选，并确保两排触点完整清晰');
  if(!candidates.length)throw Error('未找到成对的芯片引脚。请用清晰正面原图，或在修正中改选「图纸焊盘」。原测点已保留');
  return {candidates,photo:true,message:'实物照片 · '+groups.length+' 个封装候选，橙色位置需复核。',elapsed_ms:performance.now()-start};
 }
 return {detect,fromImage,contacts};
})();
if(typeof module!=='undefined')module.exports=PhotoPins;
