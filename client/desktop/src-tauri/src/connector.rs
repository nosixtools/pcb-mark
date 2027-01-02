// Cropped, flat-colour connector drawings. Require evidence for two matching
// rows before replacing the generic detector. Never synthesize missing pads.
fn connector(im:&RgbImage, [ox,oy,width,height]:[usize;4], min:usize)->Option<Vec<Blob>> {
    let rotate=height>width;
    let (w,h)=if rotate {(height,width)} else {(width,height)};
    if w<2*h || h<28 || w*h>8_000_000 {return None}
    let pixel=|x:usize,y:usize|{
        let (u,v)=if rotate {(y,x)} else {(x,y)};
        im.get_pixel((ox+u) as u32,(oy+v) as u32).0
    };
    let mut hist=[0usize;4096];
    let mut count=0;
    for i in (0..w*h).step_by((w*h/50000).max(1)){
        hist[bin(pixel(i%w,i/w))]+=1;count+=1;
    }
    let bg=(0..4096).max_by_key(|&i|hist[i])?;
    if hist[bg]*4<count {return None}
    let mut colors:Vec<_>=(0..4096).filter(|&i|i!=bg && hist[i]*100>=count).collect();
    colors.sort_by_key(|&k|std::cmp::Reverse(hist[k]));
    let mut lut=[0u8;4096];
    for (i,&k) in colors.iter().take(5).enumerate(){
        let channels=[k>>8,k>>4&15,k&15];
        let background=[bg>>8,bg>>4&15,bg&15];
        if *channels.iter().max()?<5 || (0..3).all(|j|channels[j].abs_diff(background[j])<3) {continue}
        lut[k]=(i+1) as u8;
    }
    // Keep the cores of solid fills. Thin frame lines have too little support
    // across their short axis. Text inside a pad may leave holes in the core.
    let mut mask:Vec<u8>=(0..w*h).map(|i|lut[bin(pixel(i%w,i/w))]).collect();
    let thickness=(h/48).clamp(3,16);
    // Bridge broken fills along the long axis of the drawing, before
    // rejecting thin strokes. Never bridge a visible gap of a full stroke.
    for line in mask.chunks_exact_mut(w) {
        let mut last=None;
        for x in 0..w {
            if line[x]==0 {continue}
            if let Some(i)=last {
                if x-i<=thickness && line[x]==line[i] {
                    let c=line[x];line[i+1..x].fill(c);
                }
            }
            last=Some(x);
        }
    }
    // Repair small coloured probe markers inside a pad; never cross the gap between rows.
    for x in 0..w {
        let mut last=None;
        for y in 0..h {
            let c=mask[y*w+x];
            if c==0 {continue}
            if let Some(i)=last {
                if y-i<=h/16 && mask[i*w+x]==c {
                    for k in i+1..y {mask[k*w+x]=c;}
                }
            }
            last=Some(y);
        }
    }
    for (lines,len,stride,step) in [(w,h,1,w),(h,w,w,1)] {
        for line in 0..lines {
            let at=|pos|line*stride+pos*step;
            let mut i=0;
            while i<len {
                let value=mask[at(i)];
                let mut j=i+1;
                while j<len && mask[at(j)]==value {j+=1}
                if j-i<thickness {for k in i..j {mask[at(k)]=0}}
                i=j;
            }
        }
    }
    let mut stack=Vec::new();
    let mut pads=Vec::new();
    for i in 0..mask.len(){
        if mask[i]==0 {continue}
        let a=flood(&mut mask,w,i,&mut stack);
        if a.n>=min && a.h()*12>=h && a.h()*5<=h*3 && a.w()>=thickness &&
           a.w()*5<w && a.fill()>=0.42 {
            pads.push(a);
            if pads.len()>500 {return None}
        }
    }
    pads.sort_by_key(|a|a.x);
    let mut rows=[Vec::new(),Vec::new()];
    for a in &pads {
        if a.h()*10<a.w()*14 {continue}
        let y=a.y+a.b;
        if y*3<2*h {rows[0].push(*a)}
        if y*3>4*h {rows[1].push(*a)}
    }
    if rows[0].len()<5 || rows[0].len()!=rows[1].len() {return None}
    let median=|mut v:Vec<usize>|{v.sort_unstable();v[v.len()/2]};
    let pitch=median(rows[0].windows(2).map(|a|a[1].x-a[0].x).collect());
    let width0=median(rows[0].iter().map(|a|a.w()).collect());
    if pitch<width0 || pitch>width0*4 || pitch*rows[0].len()<w/3 {return None}
    for (a,b) in rows[0].iter().zip(&rows[1]){
        if (a.x+a.r).abs_diff(b.x+b.r)*2>pitch {return None}
    }
    for row in &rows {
        for pair in row.windows(2){
            if (pair[1].x-pair[0].x).abs_diff(pitch)*4>pitch {return None}
        }
    }
    let l=rows[0].first()?.x;
    let r=rows[0].last()?.r;
    let mut result=Vec::new();
    for row in &rows {
        let y=median(row.iter().map(|a|a.y).collect());
        let b=median(row.iter().map(|a|a.b).collect());
        for a in row {
            if a.w().abs_diff(width0)*2>width0 || a.h().abs_diff(b-y+1)*3>b-y+1 {return None}
            result.push(Blob{x:a.x,r:(a.x+width0-1).min(w-1),y,b,..*a});
        }
    }
    // Wider power pads and side tabs are real contacts, even in a second colour.
    for mut a in pads {
        if (a.r<l || a.x>r) && a.w()*4>=width0*3 && (a.w()>=width0*2 || a.h()*5>=h) {
            // Recover text-covered ends only where the original colour remains.
            let supported=|y:usize|{
                let target=pixel(a.x+a.w()/2,a.y+thickness.min(a.h()-1));
                (a.x..=a.r).filter(|&x|{
                    let rgb=pixel(x,y);
                    lut[bin(rgb)]==a.c || lut[bin(target)]==a.c &&
                        (0..3).all(|i|rgb[i].abs_diff(target[i])<48)
                }).count()*5>=a.w()
            };
            let top=(a.y.saturating_sub(h/5)..=a.y).find(|&y|supported(y));
            let bottom=(a.b..=(a.b+h/5).min(h-1)).rev().find(|&y|supported(y));
            a.y=top.unwrap_or(a.y);a.b=bottom.unwrap_or(a.b);
            // Different fragments of the same labelled pad can recover the
            // same extent. Retain just one centre per physical contact.
            if a.h()*9>=h && !result.iter().any(|p|
                (p.x+p.r).abs_diff(a.x+a.r)<a.w().min(p.w()) &&
                (p.y+p.b).abs_diff(a.y+a.b)<a.h().min(p.h())) {
                result.push(a);
            }
        }
    }
    if rotate {for a in &mut result {
        std::mem::swap(&mut a.x,&mut a.y);std::mem::swap(&mut a.r,&mut a.b);
    }}
    Some(result)
}
