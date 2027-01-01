import unittest
import cv2
import numpy as np
from pcb_point_detector.pads import detect_pads


class PositioningTests(unittest.TestCase):
    def test_occluded_multicolor_circles_and_roi(self):
        image = np.zeros((400, 600, 3), np.uint8)
        for x, color in [(100, (0, 0, 128)), (250, (96, 96, 96)), (400, (128, 128, 0))]:
            cv2.circle(image, (x, 180), 30, color, -1)
        cv2.rectangle(image, (70, 140), (130, 160), (238, 238, 238), -1)
        cv2.rectangle(image, (20, 20), (570, 360), (128, 160, 128), 3)
        result = detect_pads(image, mode='positioning', roi=[40, 100, 420, 180])
        pts = sorted(result['candidates'], key=lambda p: p['x'])
        self.assertEqual(len(pts), 3)
        for point, expected in zip(pts, (100, 250, 400)):
            self.assertAlmostEqual(point['x']*600, expected, delta=2)
            self.assertAlmostEqual(point['y']*400, 180, delta=2)

    def test_readout_strips_do_not_split_neighboring_pins(self):
        image = np.zeros((500, 600, 3), np.uint8)
        for x in (100, 150):
            cv2.rectangle(image, (x, 100), (x+24, 184), (0, 0, 128), -1)
            cv2.rectangle(image, (x, 125), (x+24, 140), (238, 238, 238), -1)
        cv2.rectangle(image, (300, 100), (324, 184), (96, 96, 96), -1)
        cv2.rectangle(image, (400, 230), (550, 270), (190, 190, 190), -1)
        cv2.putText(image, 'GND', (40, 350), cv2.FONT_HERSHEY_SIMPLEX, .5, (96,96,96), 1)
        pts = detect_pads(image, mode='positioning')['candidates']
        self.assertEqual(len(pts), 3)
        for point in pts:
            self.assertEqual(point['shape'], 'rectangle')
            self.assertAlmostEqual(point['y']*500, 142, delta=2)

    def test_custom_colors_and_overlapping_samples(self):
        image = np.zeros((400, 600, 3), np.uint8)
        cv2.circle(image, (100, 120), 30, (180, 40, 160), -1)
        cv2.rectangle(image, (250, 80), (280, 160), (40, 180, 40), -1)
        colors = [[160, 40, 180], [162, 40, 180], [40, 180, 40]]
        pts = detect_pads(image, mode='sample_shape', sample_colors=colors, tolerance=10)['candidates']
        self.assertEqual(len(pts), 2)
        self.assertEqual({p['shape'] for p in pts}, {'circle', 'rectangle'})
        for bad in ([], [[-1, 0, 0]], [[1, 2]], 'red', [[1, 2, 3]]*13):
            with self.assertRaises(ValueError):
                detect_pads(image, mode='sample_shape', sample_colors=bad)

    def test_silver_preset_filters_white_and_colored_regions(self):
        image = np.zeros((400, 600, 3), np.uint8)
        cv2.rectangle(image, (50, 80), (80, 160), (180, 180, 180), -1)
        cv2.rectangle(image, (150, 80), (180, 160), (255, 255, 255), -1)
        cv2.rectangle(image, (250, 80), (280, 160), (0, 0, 128), -1)
        pts = detect_pads(image, mode='silver')['candidates']
        self.assertEqual(len(pts), 1)
        self.assertAlmostEqual(pts[0]['x']*600, 65)

    def test_background_gap_is_not_occlusion_across_scales_and_rotation(self):
        base = np.full((300, 220, 3), (12, 110, 28), np.uint8)
        color = (200, 60, 160)
        for x in (50, 90):
            cv2.rectangle(base, (x, 40), (x+24, 124), color, -1)
            cv2.rectangle(base, (x, 65), (x+24, 80), (238,238,238), -1)
            # This gap is SMALLER than the white readout, but it is background.
            cv2.rectangle(base, (x, 135), (x+24, 219), color, -1)
        cv2.rectangle(base, (0, 260), (24, 299), color, -1)
        for factor in (.5, 1, 2):
            for rotated in (False, True):
                with self.subTest(scale=factor, rotated=rotated):
                    image=cv2.resize(base,None,fx=factor,fy=factor,interpolation=cv2.INTER_NEAREST)
                    if rotated:image=cv2.rotate(image,cv2.ROTATE_90_CLOCKWISE)
                    pts=detect_pads(image,mode='sample_shape',sample_colors=[[160,60,200]],
                                    tolerance=10,min_area=max(1,40*factor*factor))['candidates']
                    self.assertEqual(len(pts),5)
                    self.assertEqual(sum('clipped' in p['review_reasons'] for p in pts),1)
                    self.assertEqual(sum('occlusion_repaired' in p['review_reasons'] for p in pts),2)
                    self.assertTrue(all(0 <= p['score'] <= 1 for p in pts))
