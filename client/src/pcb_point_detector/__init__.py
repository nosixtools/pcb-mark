"""Offline candidate detection. Input arrays use OpenCV BGR channel order."""
from dataclasses import asdict, dataclass
from pathlib import Path
import hashlib
import json
import math
from typing import Optional, Tuple, Union
import cv2
import numpy as np
from ._engine import detect, read_image

__version__ = '0.2.1'
__all__ = ['DetectionConfig', 'DetectionResult', 'detect_points', 'draw_overlay']


@dataclass(frozen=True)
class DetectionConfig:
    roi: Optional[Tuple[int, int, int, int]] = None
    hsv: Optional[Tuple[int, int, int, int, int, int]] = None
    template: Optional[str] = None
    threshold: int = 180
    invert: bool = False
    min_area: int = 12
    max_area: int = 1800
    max_aspect: float = 5.0
    score: float = 0.88
    max_candidates: int = 5000

    def __post_init__(self):
        for name in ('threshold', 'min_area', 'max_area', 'max_candidates'):
            if type(getattr(self, name)) is not int:
                raise ValueError(f'{name} must be an integer')
        if not (0 <= self.threshold <= 255 and 0 < self.min_area <= self.max_area
                and self.max_candidates > 0 and math.isfinite(self.score)
                and 0 < self.score <= 1 and math.isfinite(self.max_aspect) and self.max_aspect >= 1):
            raise ValueError('Invalid detection limits')
        if self.hsv is not None and self.template is not None:
            raise ValueError('Choose HSV or template, not both')
        for name, size in (('roi', 4), ('hsv', 6)):
            values = getattr(self, name)
            if values is not None and (len(values) != size or any(type(v) is not int for v in values)):
                raise ValueError(f'{name} requires {size} integers')


@dataclass
class DetectionResult:
    width: int
    height: int
    image_sha256: str
    hash_kind: str
    method: str
    parameters: dict
    candidates: list
    schema_version: int = 1

    def to_dict(self):
        return asdict(self)

    def to_json(self):
        return json.dumps(self.to_dict(), ensure_ascii=False, indent=2, allow_nan=False)

    def save_json(self, path: Union[str, Path]):
        Path(path).write_text(self.to_json(), encoding='utf-8')


def detect_points(source: Union[str, Path, np.ndarray],
                  config: Optional[DetectionConfig] = None) -> DetectionResult:
    """Accept a local image path or uint8 HxWx3 BGR array. Never uploads input.

    Normalized coordinates refer to the full decoded image even with an ROI.
    Candidate IDs are ephemeral; the client assigns permanent IDs after review.
    """
    config = config or DetectionConfig()
    if isinstance(source, (str, Path)):
        raw = Path(source).read_bytes()
        image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError('Cannot decode image')
        digest, kind = hashlib.sha256(raw).hexdigest(), 'file_bytes'
    elif isinstance(source, np.ndarray):
        image = source
        if image.dtype != np.uint8 or image.ndim != 3 or image.shape[2] != 3 or not image.size:
            raise ValueError('Expected nonempty uint8 HxWx3 BGR array')
        digest = hashlib.sha256(str(image.shape).encode() + image.tobytes()).hexdigest()
        kind = 'shape_and_bgr_pixels'
    else:
        raise TypeError('source must be a path or BGR numpy array')
    points = detect(image, config)
    return DetectionResult(image.shape[1], image.shape[0], digest, kind,
                           'template' if config.template else 'hsv' if config.hsv is not None else 'threshold',
                           asdict(config), points)


def draw_overlay(source: Union[str, Path, np.ndarray], result: DetectionResult) -> np.ndarray:
    """Return a BGR preview copy. Input pixels are never modified."""
    image = read_image(source) if isinstance(source, (str, Path)) else source
    if image.shape[:2] != (result.height, result.width):
        raise ValueError('Image dimensions do not match detection result')
    output = image.copy()
    for i, point in enumerate(result.candidates, 1):
        center = (round(point['x']*result.width), round(point['y']*result.height))
        cv2.circle(output, center, 5, (0,0,255), 1)
        cv2.putText(output, str(i), (center[0]+6,center[1]-4), cv2.FONT_HERSHEY_SIMPLEX,.35,(0,0,255),1)
    return output

from .pads import detect_pads
__all__.append("detect_pads")
