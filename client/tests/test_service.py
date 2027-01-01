import base64
import unittest
import cv2
import numpy as np
from pcb_point_detector.service import DetectionService

class ServiceTests(unittest.TestCase):
    def test_reuses_decode_and_rejects_private_options(self):
        image=np.zeros((200,300,3),np.uint8)
        cv2.rectangle(image,(30,30),(60,70),(0,215,255),-1)
        cv2.rectangle(image,(130,30),(160,70),(0,215,255),-1)
        encoded=base64.b64encode(cv2.imencode('.png',image)[1]).decode()
        request={'image':'data:image/png;base64,'+encoded,'options':{'mode':'auto'}}
        service=DetectionService();first=service.process(request);second=service.process(request)
        self.assertFalse(first['timing']['decode_cached']);self.assertTrue(second['timing']['decode_cached'])
        self.assertEqual(len(second['candidates']),2)
        with self.assertRaises(ValueError):service.process({**request,'options':{'mask_override':[]}})
