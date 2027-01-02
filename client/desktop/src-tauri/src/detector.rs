use image::{ImageReader,RgbImage};
use base64::{Engine,engine::general_purpose::STANDARD};
use serde_json::{Value,json};
use std::{io::Cursor,time::Instant};
pub fn decode(data:&str)->Result<RgbImage,String>{
 if data.len()>36*1024*1024{return Err("图片过大".into())}
 let buf=STANDARD.decode(data.split_once(',').ok_or("无效图片")?.1).map_err(|e|e.to_string())?;
 let reader=||ImageReader::new(Cursor::new(&buf)).with_guessed_format().map_err(|e|e.to_string());
 let (w,h)=reader()?.into_dimensions().map_err(|e|e.to_string())?;
 if w as u64*h as u64>24000000{return Err("图片超过 2400 万像素".into())}
 Ok(reader()?.decode().map_err(|e|e.to_string())?.into_rgb8())
}
#[derive(Clone,Copy)]
struct Blob{x:usize,y:usize,r:usize,b:usize,n:usize,c:u8}
impl Blob{
 fn w(self)->usize{self.r-self.x+1}
 fn h(self)->usize{self.b-self.y+1}
 fn fill(self)->f64{self.n as f64/(self.w()*self.h()) as f64}
}
fn flood(m:&mut [u8],w:usize,i:usize,q:&mut Vec<usize>)->Blob{
 let c=m[i];m[i]=0;q.clear();q.push(i);
 let mut a=Blob{x:i%w,r:i%w,y:i/w,b:i/w,c,n:0};
 while let Some(k)=q.pop(){
 let (x,y)=(k%w,k/w);a.x=a.x.min(x);a.r=a.r.max(x);a.y=a.y.min(y);a.b=a.b.max(y);a.n+=1;
 for row in y.saturating_sub(1)..=(y+1).min(m.len()/w-1){
 for j in row*w+x.saturating_sub(1)..=row*w+(x+1).min(w-1){
 if m[j]==c{m[j]=0;q.push(j)}
 }}
 }
 a
}
fn bin([r,g,b]:[u8;3])->usize{((r as usize>>4)<<8)|((g as usize>>4)<<4)|(b as usize>>4)}
fn rgb(v:&Value)->Option<[u8;3]>{serde_json::from_value(v.clone()).ok()}
// The palette is estimated from a sparse sample. Labels are assigned on the original pixels.
include!("connector.rs");
pub fn detect(im:&RgbImage,o:&Value)->Result<Value,String>{
 let start=Instant::now();
 let (iw,ih)=(im.width() as usize,im.height() as usize);
 let [x0,y0,w,h]=if o["roi"].is_null(){[0,0,iw,ih]}else{serde_json::from_value::<[usize;4]>(o["roi"].clone()).map_err(|_|"无效选区")?};
 if w==0||h==0||w>iw||h>ih||x0>iw-w||y0>ih-h{return Err("无效选区".into())}
 let mode=o["mode"].as_str().unwrap_or("auto");
 let auto=mode=="auto";let geom=auto||matches!(mode,"silver"|"sample_shape");
 let min=o["min_area"].as_u64().unwrap_or(40).max(1) as usize;
 let tol=o["tolerance"].as_i64().unwrap_or(10).clamp(1,150) as i32;
 let mut seeds=vec![];
 if mode=="sample"{seeds.extend(rgb(&o["sample_rgb"]))}
 if mode=="sample_shape"{if let Some(arr)=o["sample_colors"].as_array(){seeds.extend(arr.iter().take(12).filter_map(rgb))}}
 if mode.starts_with("sample")&&seeds.is_empty(){return Err("请先点击焊盘取色".into())}
 let pixel=|x:usize,y:usize|im.get_pixel((x0+x) as u32,(y0+y) as u32).0;
 if auto {
  if let Some(pads)=connector(im,[x0,y0,w,h],min) {
   let candidates:Vec<_>=pads.into_iter().map(|a|json!({
    "x": (x0 as f64+(a.x+a.r) as f64/2.)/iw as f64,
    "y": (y0 as f64+(a.y+a.b) as f64/2.)/ih as f64,
    "bbox_px":[x0+a.x,y0+a.y,a.w(),a.h()],"candidate_id":uuid::Uuid::new_v4().to_string(),
    "kind":"surface_pad","source":"automatic","review_status":"pending","connector_pad":true
   })).collect();
   return Ok(json!({"candidates":candidates,"elapsed_ms":start.elapsed().as_millis(),
    "message":"双排连接器 · 已按焊盘中心定位。测量序号请与原图脚号核对。"}))
  }
 }
 let mut lut=[0u8;4096];let mut palette=vec![];
 if auto{
 let mut hist=[0usize;4096];let mut count=0;
 for i in (0..w*h).step_by((w*h/60000).max(1)){hist[bin(pixel(i%w,i/w))]+=1;count+=1;}
 let mut keys:Vec<_>=(0..4096).filter(|&k|hist[k]*1000>=count&&hist[k]*3<count).collect();
 keys.sort_by_key(|&k|std::cmp::Reverse(hist[k]));
 for k in keys.into_iter().take(20){
 let channels=[k>>8,k>>4&15,k&15];
 if *channels.iter().max().unwrap()<4||*channels.iter().min().unwrap()>=14{continue}
 palette.push(k);lut[k]=palette.len() as u8;
 }
 }
 let level=if matches!(mode,"bright"|"dark"){
 let gray=image::imageops::grayscale(&image::imageops::crop_imm(im,x0 as u32,y0 as u32,w as u32,h as u32).to_image());
 imageproc::contrast::otsu_level(&gray) as usize
 }else{0};
 let mut mask=Vec::with_capacity(w*h);
 for y in 0..h{for x in 0..w{
 let p=pixel(x,y);let [r,g,b]=p.map(i32::from);
 let hi=r.max(g).max(b);let lo=r.min(g).min(b);
 let label=match mode{
 "auto"=>lut[bin(p)],
 "gold"=>(r>=140&&r>=g&&g>b&&(r-b)*255>=45*r&&(r-b)*255<=220*r&&(g-b)*30>=8*(r-b)&&(g-b)*30<=28*(r-b)) as u8,
 "silver"=>((65..245).contains(&hi)&&(hi-lo)*255<45*hi) as u8,
 "bright"|"dark"=>(((2126*r+7152*g+722*b+5000) as usize/10000>level)==(mode=="bright")) as u8,
 _=>seeds.iter().any(|s|(0..3).map(|i|(s[i] as i32-p[i] as i32).pow(2)).sum::<i32>()<=tol*tol) as u8
 };mask.push(label);
 }}
 let mut work=mask.clone();let mut q=Vec::new();let mut blobs=Vec::new();
 for i in 0..work.len(){if work[i]==0{continue}
 let a=flood(&mut work,w,i,&mut q);
 let (u,v)=(a.w(),a.h());
 if a.n>=min&&a.n<=iw*ih/(if geom{4}else{40})&&u.max(v)<=14*u.min(v)&&u*10<=iw*7&&v*10<=ih*7&&(!geom||a.fill()>=0.35&&u.min(v)>=4){
 blobs.push(a);if blobs.len()>12000{return Err("请缩小选区".into())}
 }}
 // Join aligned pieces only across a light readout overlay.
 if geom{
 let mut last=std::collections::HashMap::new();
 for i in 0..blobs.len(){
 let b=blobs[i];let key=(b.c,b.x,b.r);
 if let Some(j)=last.insert(key,i){
 let a:Blob=blobs[j];
 if a.b+1<b.y&&b.y-a.b<=a.w()+2&&a.fill()>0.6&&b.fill()>0.6{
 let mut white=0;
 for y in a.b+1..b.y{for x in a.x..=a.r{if pixel(x,y).iter().all(|&v|v>195){white+=1}}}
 if white*3>(b.y-a.b-1)*a.w(){blobs[i].y=a.y;blobs[i].n+=a.n;blobs[j].n=0;}
 }
 }
 }
 blobs.retain(|a|a.n>0);
 }
 if auto{
 let mut scores=vec![0.;palette.len()+1];
 for c in 1..scores.len(){
 let mut sizes:Vec<_>=blobs.iter().filter(|a|a.c as usize==c).map(|a|a.w().min(a.h()) as f64*a.fill()).collect();
 if sizes.len()>=2{sizes.sort_by(f64::total_cmp);scores[c]=sizes[sizes.len()/2];}
 }
 let best=scores.iter().copied().fold(0.,f64::max);
 blobs.retain(|a|best>0.&&scores[a.c as usize]>=best*0.45);
 }
 let mut points=vec![];
 for a in blobs{
 let mut targets=vec![];
 if o["split_holes"]==true{
 let mut inv:Vec<_>=(0..a.w()*a.h()).map(|k|(mask[(a.y+k/a.w())*w+a.x+k%a.w()]!=a.c) as u8).collect();
 for i in 0..inv.len(){if inv[i]==0{continue}
 let hole=flood(&mut inv,a.w(),i,&mut q);
 if hole.x>0&&hole.y>0&&hole.r+1<a.w()&&hole.b+1<a.h()&&hole.n>=8&&hole.fill()>0.5&&hole.w().max(hole.h())<=hole.w().min(hole.h())*2{
 targets.push((a.x+(hole.x+hole.r)/2,a.y+(hole.y+hole.b)/2));
 }}
 }
 let holes=!targets.is_empty();
 if !holes{targets.push(((a.x+a.r)/2,(a.y+a.b)/2))}
 for (cx,cy) in targets{
 if points.len()>=5000{return Err("超过 5000 个点，请缩小范围".into())}
 let mut pos=(cx,cy);
 if (holes||!geom||a.fill()>0.7)&&mask[cy*w+cx]!=a.c{
 let mut d=usize::MAX;
 for y in a.y..=a.b{if y.abs_diff(cy).pow(2)>=d{continue}
 for x in a.x..=a.r{let dist=x.abs_diff(cx).pow(2)+y.abs_diff(cy).pow(2);
 if dist<d&&mask[y*w+x]==a.c{pos=(x,y);d=dist}
 }}
 }
 let mut p=json!({"x":(pos.0+x0) as f64/iw as f64,"y":(pos.1+y0) as f64/ih as f64,
 "candidate_id":uuid::Uuid::new_v4().to_string(),"bbox_px":[a.x+x0,a.y+y0,a.w(),a.h()],"kind":if holes{"hole_contact"}else{"surface_pad"},"review_status":"pending","source":"automatic","score":null});
 if holes{p["hole_center_px"]=json!([cx+x0,cy+y0]);}
 points.push(p);
 }
 }
 Ok(json!({"candidates":points,"elapsed_ms":start.elapsed().as_millis(),"message":if points.is_empty(){"请手动取色或缩小选区"}else{""}}))
}
