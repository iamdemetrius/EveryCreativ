"""Sharpen small Ad Library screenshots so they look crisp on cards.

Usage from Python:  from enhance import add_image;  add_image(src_path, 'company-slug.jpg')
                    add_strip([src1, src2, ...], 'company-carousel.jpg')   # carousel cards side by side
Keeps the untouched original in seed/originals/, writes the enhanced copy to seed/ and public/samples/.
Images 800px or smaller on their long side are upscaled 3x with FSRCNN (a light model that keeps text
faithful), lightly sharpened, and capped at 1920px. Larger images are kept as they are (capped at 1920px).
Needs: opencv-contrib-python-headless<5 and the FSRCNN_x3.pb model (path in SR_MODEL, or /tmp/sr).
"""
import os, shutil, cv2
SR_MODEL = os.environ.get('SR_MODEL', '/tmp/sr/FSRCNN_x3.pb')
_sr = None

def _model():
    global _sr
    if _sr is None:
        _sr = cv2.dnn_superres.DnnSuperResImpl_create(); _sr.readModel(SR_MODEL); _sr.setModel('fsrcnn', 3)
    return _sr

def enhance(img, cap=1920):
    h, w = img.shape[:2]
    if max(h, w) > 800:
        s = min(1, 1920 / max(h, w))
        return cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else img
    up = _model().upsample(img)
    up = cv2.addWeighted(up, 1.35, cv2.GaussianBlur(up, (0, 0), 1.2), -0.35, 0)
    s = cap / max(up.shape[:2])
    return cv2.resize(up, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else up

def _save(img, name, original=None):
    os.makedirs('seed/originals', exist_ok=True)
    if original is not None: cv2.imwrite('seed/originals/' + name, original, [cv2.IMWRITE_JPEG_QUALITY, 95])
    cv2.imwrite('seed/' + name, img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite('public/samples/' + name, img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return img.shape[1], img.shape[0]

def add_image(src, name):
    o = cv2.imread(src)
    return _save(enhance(o), name, o)

def add_strip(srcs, name, h=900, gap=12):
    tiles = []
    for p in srcs:
        e = enhance(cv2.imread(p)); s = h / e.shape[0]
        tiles.append(cv2.resize(e, None, fx=s, fy=s, interpolation=cv2.INTER_AREA))
    sep = 255 * __import__('numpy').ones((h, gap, 3), dtype='uint8')
    row = tiles[0]
    for t in tiles[1:]: row = cv2.hconcat([row, sep, t])
    return _save(row, name)
