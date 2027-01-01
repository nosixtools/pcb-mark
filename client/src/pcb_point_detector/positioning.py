"""Color-guided region proposals for diagrams, with local occlusion repair.

Geometry scores are review priorities, not calibrated probabilities. No model or OCR.
"""
import cv2
import numpy as np


def _background(crop, selected):
    """Estimate the dominant unselected background without assuming its hue."""
    step = max(1, int(np.sqrt(crop.shape[0]*crop.shape[1]/30000)))
    pixels = crop[::step, ::step]
    samples = pixels[~selected[::step, ::step]]
    if not len(samples):
        return np.zeros(selected.shape, bool)
    quantized = samples.astype(np.int32)//16
    keys = quantized[:, 0]*256 + quantized[:, 1]*16 + quantized[:, 2]
    dominant = np.bincount(keys, minlength=4096).argmax()
    center = np.median(samples[keys == dominant], axis=0)
    return np.linalg.norm(crop.astype(np.float32)-center, axis=2) < 30


def _box_union(a, b):
    x, y = min(a[0], b[0]), min(a[1], b[1])
    return (x, y, max(a[0]+a[2], b[0]+b[2])-x, max(a[1]+a[3], b[1]+b[3])-y)


def _occluded_gap(a, b, background, pixels):
    """Join aligned fragments only across an overlay, never a background separator."""
    for axis in (0, 1):
        cross = 1-axis
        first, second = (a, b) if a[axis] <= b[axis] else (b, a)
        end = first[axis]+first[axis+2]
        gap = second[axis]-end
        width_a, width_b = first[cross+2], second[cross+2]
        lo = max(first[cross], second[cross])
        hi = min(first[cross]+width_a, second[cross]+width_b)
        overlap = hi-lo
        if not (0 < gap <= min(width_a, width_b)*.9
                and min(width_a,width_b)/max(width_a,width_b) >= .75
                and overlap >= max(width_a,width_b)*.8):
            continue
        # An actual colored bridge would belong to the same connected component.
        region = (slice(lo,hi),slice(end,second[axis])) if axis==0 else (slice(end,second[axis]),slice(lo,hi))
        bg = background[region]
        if not bg.size or bg.mean() > .18 or pixels[region].mean() > .15:
            continue
        # A transverse line of board background is evidence of two separate pads.
        if bg.mean(axis=axis).max() > .7:
            continue
        return True
    return False


def _regions(pixels, background, min_area):
    contours, _ = cv2.findContours(pixels.astype(np.uint8)*255, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    regions = []
    for contour in contours:
        hull = cv2.convexHull(contour)
        box = cv2.boundingRect(hull)
        if cv2.contourArea(hull) < min_area*.35 or min(box[2:]) < 2:
            continue
        regions.append({'contour':hull, 'box':box, 'repaired':False})
    if len(regions)>5000:
        raise ValueError('候选碎片过多，请缩小识别区域或降低颜色容差')
    # Spatial ordering bounds most comparisons; repair only neighboring extents.
    for axis in (0, 1):
        regions.sort(key=lambda r:r['box'][axis])
        removed=set()
        for i, a in enumerate(regions):
            if i in removed:
                continue
            for j in range(i+1,len(regions)):
                if j in removed:
                    continue
                b=regions[j]
                if b['box'][axis] > a['box'][axis]+a['box'][axis+2]+a['box'][3-axis]*.9:
                    break
                if _occluded_gap(a['box'],b['box'],background,pixels):
                    a['box']=_box_union(a['box'],b['box'])
                    a['contour']=cv2.convexHull(np.concatenate([a['contour'],b['contour']]))
                    a['repaired']=True
                    removed.add(j)
        regions=[r for i,r in enumerate(regions) if i not in removed]
    return regions


def positioning_shapes(crop, min_area, max_area, masks=None):
    height,width=crop.shape[:2]
    if masks is None:
        hue,sat,val=cv2.split(cv2.cvtColor(crop,cv2.COLOR_BGR2HSV))
        masks={'red':((hue<12)|(hue>170))&(sat>100)&(val>45),
               'gray':(sat<35)&(val>40)&(val<150),
               'cyan':(hue>75)&(hue<105)&(sat>100)&(val>45)}
    selected=np.logical_or.reduce(list(masks.values()))
    background=_background(crop,selected)
    proposals=[]
    for color,pixels in masks.items():
        thickness=cv2.distanceTransform(cv2.copyMakeBorder(pixels.astype(np.uint8),1,1,1,1,cv2.BORDER_CONSTANT,value=0),cv2.DIST_L2,5)[1:-1,1:-1]
        for region in _regions(pixels,background,min_area):
            hull=region['contour'];x,y,w,h=region['box']
            area=cv2.contourArea(hull)
            if not min_area<=area<=max_area or min(w,h)<max(3,np.sqrt(min_area)*1.5):
                continue
            if thickness[y:y+h,x:x+w].max() < max(1.5,min(w,h)*.12):
                continue
            fill=float(pixels[y:y+h,x:x+w].mean())
            rotated=cv2.minAreaRect(hull)
            rw,rh=rotated[1]
            rectangularity=area/max(1,rw*rh)
            aspect=max(rw,rh)/max(1,min(rw,rh))
            if fill<.25 or aspect>20:
                continue
            (cx,cy),radius=cv2.minEnclosingCircle(hull)
            arc=float(np.mean(np.linalg.norm(hull[:,0]-[cx,cy],axis=1)>radius*.94))
            circle=(len(hull)>=8 and .65<w/h<1.5 and arc>.45
                    and area/max(1,np.pi*radius**2)>.45)
            if circle:
                shape='circle'; geometry=.8+.2*arc
            elif rectangularity>=.85:
                shape='rectangle';cx,cy=rotated[0];geometry=rectangularity
            else:
                # Rounded/irregular pads remain visible as lower-confidence candidates.
                shape='region';cx,cy=x+(w-1)/2,y+(h-1)/2;geometry=rectangularity*.8
            score=.65*geometry+.35*min(1,fill/.75)
            if score<.55:
                continue
            reasons=[]
            if x==0 or y==0 or x+w>=width or y+h>=height:
                reasons.append('clipped');score-=.15
            if region['repaired']:
                reasons.append('occlusion_repaired');score-=.08
            if shape=='region':
                reasons.append('irregular_shape')
            proposals.append((cx,cy,(x,y,w,h),shape,color,
                              {'score':round(max(0,score),3),'review_reasons':reasons,
                               'radius_px':float(radius) if circle else None}))
    # Contained small letter islands are not separate pads. Larger candidates win.
    filtered=[]
    for item in sorted(proposals,key=lambda p:p[2][2]*p[2][3],reverse=True):
        x,y,w,h=item[2]
        if any(max(0,min(x+w,q[2][0]+q[2][2])-max(x,q[2][0]))
               *max(0,min(y+h,q[2][1]+q[2][3])-max(y,q[2][1])) >= w*h*.65
               or (q[3]=='circle' and w*h<q[2][2]*q[2][3]*.35
                   and np.hypot(item[0]-q[0],item[1]-q[1])<q[5]['radius_px'])
               for q in filtered):
            continue
        filtered.append(item)
    return filtered
