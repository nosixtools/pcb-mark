"""Automatic palette proposal on a thumbnail, full-resolution final detection.
No fixed pad hue; conservative geometric/color heuristics, not semantic recognition.
"""
import time
import cv2
import numpy as np
from .positioning import positioning_shapes


def detect_automatic(image, *, min_area=40, max_area=None, roi=None, split_holes=False):
    from .pads import detect_pads
    started=time.perf_counter();height,width=image.shape[:2]
    x0,y0,rw,rh=roi if roi else (0,0,width,height)
    crop=image[y0:y0+rh,x0:x0+rw]
    scale=min(1,1100/max(rw,rh))
    thumb=cv2.resize(crop,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA) if scale<1 else crop
    step=max(1,int(np.sqrt(thumb.shape[0]*thumb.shape[1]/30000)))
    samples=thumb[::step,::step].reshape(-1,3)
    q=samples.astype(np.int32)//16;keys=q[:,0]*256+q[:,1]*16+q[:,2]
    hist=np.bincount(keys,minlength=4096);seen=[];palettes=[]
    for index in np.argsort(hist)[::-1][:24]:
        if hist[index]<len(samples)*.003:break
        color=np.median(samples[keys==index],axis=0).astype(np.uint8)
        lab=cv2.cvtColor(color.reshape(1,1,3),cv2.COLOR_BGR2LAB)[0,0].astype(float)
        if lab[0]<22 or any(np.linalg.norm(lab-other)<20 for other in seen):continue
        seen.append(lab)
        lower=np.clip(color.astype(int)-18,0,255).astype(np.uint8);upper=np.clip(color.astype(int)+18,0,255).astype(np.uint8)
        mask=cv2.inRange(thumb,lower,upper)>0
        coverage=float(mask.mean())
        if coverage>.32:continue
        proposals=positioning_shapes(thumb,max(2,min_area*scale*scale),thumb.shape[0]*thumb.shape[1]*.08,{'auto':mask})
        if len(proposals)<2:continue
        fill=float(np.median([mask[y:y+h,x:x+w].mean() for _,_,(x,y,w,h),*rest in proposals]))
        short=float(np.median([min(p[2][2:]) for p in proposals]))
        if fill<.68:continue
        score=fill*short**.35
        # White readout boxes and thin silkscreen are often perforated by lettering.
        if min(color)>225 and fill<.92:score*=.45
        circles=sum(p[3]=='circle' for p in proposals)/len(proposals)
        palettes.append({'rgb':color[::-1].tolist(),'lower':lower,'upper':upper,'score':score,
                         'engine':'regions' if fill>.91 and circles<.5 else 'shapes','fill':fill})
        if len(palettes)>=8:break
    palettes.sort(key=lambda p:p['score'],reverse=True)
    chosen=[p for p in palettes if p['score']>=palettes[0]['score']*.68][:4] if palettes else []
    result=[]
    for p in chosen:
        mask=cv2.inRange(crop,p['lower'],p['upper'])
        detected=detect_pads(image,mode='gold' if p['engine']=='regions' else 'positioning',min_area=min_area,
                             max_area=max_area,roi=roi,split_holes=split_holes,mask_override=mask)
        for item in detected['candidates']:
            if any(abs(item['x']-q['x'])*width<3 and abs(item['y']-q['y'])*height<3 for q in result):continue
            item['auto_color']=p['rgb'];result.append(item)
    if len(result)>5000:raise ValueError('候选点过多，请框选较小区域')
    elapsed=(time.perf_counter()-started)*1000
    return {'width':width,'height':height,'method':'auto','candidates':result,
            'parameters':{'min_area':min_area,'max_area':max_area,'roi':roi,'split_holes':split_holes},
            'automatic':{'colors':[p['rgb'] for p in chosen],'engines':[p['engine'] for p in chosen],
                         'preview_scale':scale,'needs_review':True},'elapsed_ms':round(elapsed,1),
            'message':'自动候选需要复核；遗漏时可改用取色识别' if result else '未找到可靠颜色，请框选图纸区域或使用手动取色'}
