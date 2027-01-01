import json
from pathlib import Path
import tempfile
import unittest
import cv2
import numpy as np
from pcb_point_detector import DetectionConfig, detect_points, draw_overlay

class DetectorTests(unittest.TestCase):
    def setUp(self):
        self.image = np.zeros((120,160,3),np.uint8)
        for x,y in [(20,20),(60,20),(20,70)]:
            cv2.rectangle(self.image,(x,y),(x+10,y+8),(230,230,230),-1)

    def test_threshold_coordinates_json(self):
        result = detect_points(self.image)
        self.assertEqual(len(result.candidates),3)
        self.assertAlmostEqual(result.candidates[0]['x']*160,25)
        self.assertEqual(json.loads(result.to_json())['height'],120)

    def test_roi_full_coordinates(self):
        result = detect_points(self.image,DetectionConfig(roi=(50,10,40,40)))
        self.assertEqual(len(result.candidates),1)
        self.assertAlmostEqual(result.candidates[0]['x']*160,65)

    def test_hsv(self):
        result = detect_points(self.image,DetectionConfig(hsv=(0,0,200,179,30,255)))
        self.assertEqual(len(result.candidates),3)

    def test_template_and_unicode_path(self):
        with tempfile.TemporaryDirectory() as folder:
            template = Path(folder)/'焊盘 模板.png'
            cv2.imencode('.png',self.image[16:33,16:35])[1].tofile(str(template))
            config = DetectionConfig(template=str(template),score=.99)
            self.assertEqual(len(detect_points(self.image,config).candidates),3)
            board = Path(folder)/'主板.png'
            cv2.imencode('.png',self.image)[1].tofile(str(board))
            self.assertEqual(detect_points(board).hash_kind,'file_bytes')

    def test_preview_does_not_mutate(self):
        before=self.image.copy()
        preview=draw_overlay(self.image,detect_points(self.image))
        np.testing.assert_array_equal(self.image,before)
        self.assertFalse(np.array_equal(preview,before))

    def test_invalid_inputs_and_limit(self):
        for config in [DetectionConfig(roi=(-1,0,5,5)),DetectionConfig(max_candidates=1)]:
            with self.assertRaises(ValueError):
                detect_points(self.image,config)
        with self.assertRaises(ValueError):
            DetectionConfig(score=float('nan'))
        with self.assertRaises(ValueError):
            detect_points(np.zeros((10,10)))
        with self.assertRaises(ValueError):
            DetectionConfig(hsv=(0,0,0,179,255,255),template='pad.png')

if __name__=='__main__':
    unittest.main()
