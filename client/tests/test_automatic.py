import unittest
import cv2
import numpy as np
from pcb_point_detector.pads import detect_pads


class AutomaticTests(unittest.TestCase):
    def test_multicolor_circles_without_color_input(self):
        im=np.zeros((500,900,3),np.uint8)
        for row in range(4):
            for col in range(8):
                x,y=70+col*100,70+row*100
                color=[(0,0,128),(96,96,96),(128,128,0)][col%3]
                cv2.circle(im,(x,y),24,color,-1)
                if col%3==0:
                    cv2.rectangle(im,(x-24,y-35),(x+24,y-13),(238,238,238),-1)
                    cv2.putText(im,'278',(x-22,y-15),cv2.FONT_HERSHEY_SIMPLEX,.45,(0,0,0),1)
        r=detect_pads(im,mode='auto')
        self.assertEqual(len(r['candidates']),32)
        self.assertGreaterEqual(len(r['automatic']['colors']),3)

    def test_yellow_pins_on_green_background(self):
        im=np.full((300,700,3),(0,128,0),np.uint8)
        for y in (30,180):
            for x in range(60,650,70):
                cv2.rectangle(im,(x,y),(x+24,y+80),(0,215,255),-1)
                cv2.rectangle(im,(x,y+20),(x+24,y+32),(238,238,238),-1)
                cv2.putText(im,'33',(x,y+30),cv2.FONT_HERSHEY_SIMPLEX,.3,(0,0,0),1)
        r=detect_pads(im,mode='auto')
        self.assertEqual(len(r['candidates']),18)

    def test_blank_has_no_candidates(self):
        r=detect_pads(np.full((200,300,3),255,np.uint8),mode='auto')
        self.assertEqual(r['candidates'],[])
        self.assertIn('手动',r['message'])
