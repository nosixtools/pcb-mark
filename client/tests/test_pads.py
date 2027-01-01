import unittest
import cv2
import numpy as np
from pcb_point_detector.pads import detect_pads

class PadTests(unittest.TestCase):
    def setUp(self):
        self.image=np.zeros((400,600,3),np.uint8)
        self.image[:]=(0,95,0)
        cv2.rectangle(self.image,(30,30),(180,220),(135,199,234),-1)
        for x in (60,110,150):
            for y in (60,110,160):
                cv2.circle(self.image,(x,y),8,(0,0,0),-1)
        cv2.rectangle(self.image,(300,40),(330,80),(135,199,234),-1)
        cv2.rectangle(self.image,(400,40),(450,80),(255,255,255),-1)

    def test_one_ground_region_one_point(self):
        result=detect_pads(self.image,max_area=50000)
        self.assertEqual(len(result['candidates']),2)
        for p in result['candidates']:
            x,y=round(p['x']*600),round(p['y']*400)
            np.testing.assert_array_equal(self.image[y,x],(135,199,234))
        small=[p for p in result['candidates'] if p['x']>.4][0]
        self.assertAlmostEqual(small['x']*600,315)
        self.assertAlmostEqual(small['y']*400,60)

    def test_optional_split(self):
        result=detect_pads(self.image,max_area=50000,split_holes=True)
        self.assertEqual(len(result['candidates']),10)

    def test_sample_and_roi(self):
        result=detect_pads(self.image,mode='sample',sample_rgb=[234,199,135],roi=[290,30,60,60])
        self.assertEqual(len(result['candidates']),1)
        self.assertAlmostEqual(result['candidates'][0]['x']*600,315)

    def test_validation(self):
        for options in ({'mode':'no'},{'mode':'sample'},{'roi':[-1,0,1,2]},{'min_area':float('nan')}):
            with self.assertRaises(ValueError):detect_pads(self.image,**options)
