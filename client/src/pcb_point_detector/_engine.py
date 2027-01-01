"""Generate reviewable PCB pad candidates; no electrical semantics inferred."""
import argparse
import hashlib
import json
from pathlib import Path
import uuid

import cv2
import numpy as np


def read_image(path):
    image = cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f'Cannot decode image: {path}')
    return image


def detect(image, args):
    height, width = image.shape[:2]
    x, y, w, h = args.roi or (0, 0, width, height)
    if min(x, y) < 0 or min(w, h) <= 0 or x + w > width or y + h > height:
        raise ValueError('ROI outside image')
    crop = image[y:y+h, x:x+w]
    boxes = []
    if args.template:
        template = read_image(args.template)
        th, tw = template.shape[:2]
        if th > h or tw > w or float(template.std()) < 1:
            raise ValueError('Template too large or has insufficient texture')
        scores = cv2.matchTemplate(crop, template, cv2.TM_SQDIFF_NORMED)
        # Greedy spatial suppression prevents overlapping duplicate detections.
        while len(boxes) < args.max_candidates:
            low, _, loc, _ = cv2.minMaxLoc(scores)
            if 1 - low < args.score:
                break
            px, py = loc
            boxes.append((px, py, tw, th, float(1-low)))
            rx, ry = max(1, tw//2), max(1, th//2)
            scores[max(0, py-ry):py+ry+1, max(0, px-rx):px+rx+1] = 2
    else:
        if args.hsv:
            lo, hi = np.array(args.hsv[:3]), np.array(args.hsv[3:])
            if np.any(lo > hi) or lo.min() < 0 or hi[0] > 179 or hi[1:].max() > 255:
                raise ValueError('Invalid HSV interval')
            mask = cv2.inRange(cv2.cvtColor(crop, cv2.COLOR_BGR2HSV), lo, hi)
        else:
            gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
            _, mask = cv2.threshold(gray, args.threshold, 255,
                                    cv2.THRESH_BINARY_INV if args.invert else cv2.THRESH_BINARY)
        count, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
        for px, py, bw, bh, area in stats[1:count]:
            if args.min_area <= area <= args.max_area and max(bw/bh, bh/bw) <= args.max_aspect:
                boxes.append((int(px), int(py), int(bw), int(bh), None))
        if len(boxes) > args.max_candidates:
            raise ValueError('Too many candidates; narrow ROI or adjust filters')
    if args.template and len(boxes) == args.max_candidates and 1 - cv2.minMaxLoc(scores)[0] >= args.score:
        raise ValueError('Too many candidates; narrow ROI or increase limit')
    points = []
    for px, py, bw, bh, score in sorted(boxes, key=lambda b: (b[1], b[0])):
        cx, cy = x + px + (bw-1)/2, y + py + (bh-1)/2
        points.append({'candidate_id': str(uuid.uuid4()), 'x': cx/width, 'y': cy/height,
                       'bbox_px': [x+px, y+py, bw, bh], 'score': score,
                       'review_status': 'pending'})
    return points


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--roi', type=int, nargs=4)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--hsv', type=int, nargs=6)
    group.add_argument('--template', type=Path)
    parser.add_argument('--threshold', type=int, default=180)
    parser.add_argument('--invert', action='store_true')
    parser.add_argument('--min-area', type=int, default=12)
    parser.add_argument('--max-area', type=int, default=1800)
    parser.add_argument('--max-aspect', type=float, default=5)
    parser.add_argument('--score', type=float, default=.88)
    parser.add_argument('--max-candidates', type=int, default=5000)
    args = parser.parse_args()
    if not (0 <= args.threshold <= 255 and 0 < args.score <= 1 and
            0 < args.min_area <= args.max_area and args.max_aspect >= 1 and args.max_candidates > 0):
        parser.error('Invalid threshold, area, aspect, score or candidate limit')
    image = read_image(args.image)
    points = detect(image, args)
    args.out.mkdir(parents=True, exist_ok=True)
    payload = {'schema_version': 1, 'image_sha256': hashlib.sha256(args.image.read_bytes()).hexdigest(),
               'width': image.shape[1], 'height': image.shape[0],
               'method': 'template' if args.template else 'hsv' if args.hsv else 'threshold',
               'parameters': {k: str(v) if isinstance(v, Path) else v for k,v in vars(args).items()},
               'candidates': points}
    (args.out/'candidates.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
    overlay = image.copy()
    for i, point in enumerate(points, 1):
        cx, cy = round(point['x']*image.shape[1]), round(point['y']*image.shape[0])
        cv2.circle(overlay, (cx,cy), 5, (0,0,255), 1)
        cv2.putText(overlay, str(i), (cx+6,cy-4), cv2.FONT_HERSHEY_SIMPLEX, .35, (0,0,255), 1)
    ok, encoded = cv2.imencode('.png', overlay)
    if not ok:
        raise ValueError('Failed to encode preview')
    encoded.tofile(str(args.out/'overlay.png'))
    print(json.dumps({'candidate_count':len(points), 'output':str(args.out)}))


if __name__ == '__main__':
    main()
