"""Reusable single-image decode cache shared by HTTP and desktop workers."""
import base64
import time
import threading
import cv2
import numpy as np
from .pads import detect_pads


class DetectionService:
    def __init__(self):
        self.lock=threading.Lock()
        self.encoded=None
        self.image=None

    def process(self,request):
        with self.lock:
            started=time.perf_counter()
            encoded=request['image']
            if not isinstance(encoded,str) or len(encoded)>36*1024*1024:raise ValueError('图片数据过大')
            cached=encoded==self.encoded and self.image is not None
            if not cached:
                raw=base64.b64decode(encoded.split(',',1)[1],validate=True)
                decoded=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)
                if decoded is None or decoded.shape[0]*decoded.shape[1]>24000000:raise ValueError('图片无效或超过 2400 万像素')
                self.image=decoded;self.encoded=encoded
            options=request.get('options',{})
            allowed={'mode','sample_rgb','sample_colors','tolerance','min_area','max_area','roi','split_holes'}
            if not isinstance(options,dict) or set(options)-allowed:raise ValueError('Unknown options')
            decoded_at=time.perf_counter()
            result=detect_pads(self.image,**options)
            result['timing']={'decode_ms':round((decoded_at-started)*1000,1),
                              'detect_ms':round((time.perf_counter()-decoded_at)*1000,1),'decode_cached':cached}
            return result
