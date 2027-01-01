"""Screenshot pad proposals. Geometry candidates require human confirmation."""
import math
import uuid
import cv2
import numpy as np
from .positioning import positioning_shapes


def detect_pads(image, *, mode='gold', sample_rgb=None, tolerance=35,
                min_area=40, max_area=None, roi=None, split_holes=False, sample_colors=None, mask_override=None):
    if not isinstance(image, np.ndarray) or image.dtype != np.uint8 or image.ndim != 3 or image.shape[2] != 3:
        raise ValueError('Expected uint8 BGR image')
    height, width = image.shape[:2]
    if not height or not width or width*height > 24000000:
        raise ValueError('Image must contain 1–24 million pixels')
    if mode not in ('gold', 'bright', 'dark', 'sample', 'positioning', 'sample_shape', 'silver', 'auto'):
        raise ValueError('Unknown detection mode')
    if not math.isfinite(float(min_area)) or min_area < 1:
        raise ValueError('Invalid minimum area')
    max_area = max_area if max_area is not None else width*height*(.25 if mode in ('positioning','sample_shape','silver','auto') else .025)
    if not math.isfinite(float(max_area)) or max_area < min_area:
        raise ValueError('Invalid maximum area')
    x0,y0,rw,rh = roi if roi is not None else (0,0,width,height)
    if any(type(v) is not int for v in (x0,y0,rw,rh)) or min(x0,y0)<0 or min(rw,rh)<1 or x0+rw>width or y0+rh>height:
        raise ValueError('Invalid ROI')
    if mode=='auto':
        from .automatic import detect_automatic
        return detect_automatic(image,min_area=min_area,max_area=max_area,roi=roi,split_holes=split_holes)
    crop=image[y0:y0+rh,x0:x0+rw]
    hsv=cv2.cvtColor(crop,cv2.COLOR_BGR2HSV)
    shape_masks=None
    if mode=='sample_shape':
        colors=sample_colors if sample_colors is not None else ([sample_rgb] if sample_rgb is not None else [])
        if not isinstance(colors,list) or not 1<=len(colors)<=12 or any(not isinstance(c,list) or len(c)!=3 or any(type(v) is not int or not 0<=v<=255 for v in c) for c in colors):
            raise ValueError('请先选取 1–12 种焊盘颜色')
        if not math.isfinite(float(tolerance)) or not 1<=tolerance<=150:
            raise ValueError('Invalid color tolerance')
        lab=cv2.cvtColor(crop,cv2.COLOR_BGR2LAB).astype(np.float32)
        pixels=np.zeros(crop.shape[:2],bool)
        for color in colors:
            seed=cv2.cvtColor(np.uint8([[color[::-1]]]),cv2.COLOR_BGR2LAB)[0,0].astype(np.float32)
            pixels |= np.linalg.norm(lab-seed,axis=2)<=tolerance
        shape_masks={'sampled':pixels}
    elif mode=='silver':
        shape_masks={'silver':(hsv[:,:,1]<45)&(hsv[:,:,2]>=65)&(hsv[:,:,2]<245)}
    if mask_override is not None:
        if mask_override.shape!=crop.shape[:2] or mask_override.dtype!=np.uint8:raise ValueError('Invalid mask')
        shape_masks={'auto':mask_override>0}
        mask=mask_override if mode=='gold' else np.zeros(crop.shape[:2],np.uint8)
    elif mode in ('positioning','sample_shape','silver'):
        mask=np.zeros(crop.shape[:2],np.uint8)
    elif mode=='gold':
        mask=cv2.inRange(hsv,np.array([8,45,140]),np.array([28,220,255]))
    elif mode=='sample':
        if sample_rgb is None or len(sample_rgb)!=3 or any(not isinstance(v,int) or not 0<=v<=255 for v in sample_rgb):
            raise ValueError('Choose a pad color first')
        if not 1<=tolerance<=150:
            raise ValueError('Invalid color tolerance')
        lab=cv2.cvtColor(crop,cv2.COLOR_BGR2LAB).astype(np.float32)
        seed=cv2.cvtColor(np.uint8([[sample_rgb[::-1]]]),cv2.COLOR_BGR2LAB)[0,0].astype(np.float32)
        mask=np.uint8(np.linalg.norm(lab-seed,axis=2)<=tolerance)*255
    else:
        gray=cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY)
        _,mask=cv2.threshold(gray,0,255,(cv2.THRESH_BINARY if mode=='bright' else cv2.THRESH_BINARY_INV)|cv2.THRESH_OTSU)
    # Keep the raw mask: opening can erase fine pins or join neighboring pads.
    count,labels,stats,_=cv2.connectedComponentsWithStats(mask,8)
    result=[]
    def append(cx,cy,box,kind,center=None):
        px,py,bw,bh=box
        point={'candidate_id':str(uuid.uuid4()),'x':float((x0+cx)/width),'y':float((y0+cy)/height),
               'bbox_px':[int(x0+px),int(y0+py),int(bw),int(bh)],'score':None,
               'review_status':'pending','source':'automatic','kind':kind}
        if center is not None:
            point['hole_center_px']=[float(x0+center[0]),float(y0+center[1])]
        result.append(point)
    if mode in ('positioning','sample_shape','silver'):
        for cx,cy,box,shape,color,metadata in positioning_shapes(crop,min_area,max_area,shape_masks):
            append(cx,cy,box,'positioning_pad')
            result[-1].update(shape=shape,color_class=color,**metadata)
    for label in range(1,count):
        x,y,w,h,area=map(int,stats[label])
        if not min_area<=area<=max_area or max(w/h,h/w)>14 or (w>width*.7 or h>height*.7):
            continue
        component=np.uint8(labels[y:y+h,x:x+w]==label)*255
        contours,hierarchy=cv2.findContours(component,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
        holes=[]
        if hierarchy is not None and split_holes:
            for contour,relation in zip(contours,hierarchy[0]):
                if relation[3]<0:
                    continue
                hole_area=cv2.contourArea(contour)
                perimeter=cv2.arcLength(contour,True)
                if hole_area<max(8,min_area*.12) or not perimeter or 4*math.pi*hole_area/perimeter**2<.55:
                    continue
                (hx,hy),radius=cv2.minEnclosingCircle(contour)
                # Ignore mounting holes vastly larger than the surrounding contact ring.
                if hole_area>area*3:
                    continue
                holes.append((hx,hy,radius))
        distance=cv2.distanceTransform(cv2.copyMakeBorder(component,1,1,1,1,cv2.BORDER_CONSTANT,value=0),cv2.DIST_L2,5)[1:-1,1:-1]
        if holes:
            for hx,hy,radius in holes:
                # Find copper near each hole, choosing the thickest local contact region.
                margin=max(3,round(radius*.65))
                reach=math.ceil(radius+margin)
                lx,ly=max(0,int(hx)-reach),max(0,int(hy)-reach)
                rx,ry=min(w,int(hx)+reach+1),min(h,int(hy)+reach+1)
                yy,xx=np.ogrid[ly:ry,lx:rx]
                local=distance[ly:ry,lx:rx].copy()
                local[(xx-hx)**2+(yy-hy)**2>(radius+margin)**2]=0
                _,value,_,pos=cv2.minMaxLoc(local)
                if value<=0:
                    continue
                cx,cy=x+lx+pos[0],y+ly+pos[1]
                append(cx,cy,(x+lx,y+ly,rx-lx,ry-ly),'hole_contact',(x+hx,y+hy))
        else:
            # Maximum inscribed disk stays on copper even for concave pads.
            maximum=float(distance.max())
            ys,xs=np.where(distance>=maximum-.1)
            nearest=int(np.argmin((xs-(w-1)/2)**2+(ys-(h-1)/2)**2))
            pos=(int(xs[nearest]),int(ys[nearest]))
            append(x+pos[0],y+pos[1],(x,y,w,h),'surface_pad')
    if len(result)>5000:
        raise ValueError('Over 5000 candidates; select a smaller region')
    result.sort(key=lambda p:(p['y'],p['x']))
    return {'width':width,'height':height,'method':mode,'candidates':result,
            'parameters':{'min_area':min_area,'max_area':max_area,'roi':roi,'split_holes':split_holes,
                          'sample_rgb':sample_rgb,'sample_colors':sample_colors,'tolerance':tolerance}}
