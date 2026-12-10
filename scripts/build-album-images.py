#!/usr/bin/env python3
"""
DIGITAL GROWTHSCALE: ALBUM IMAGE BUILDER
------------------------------------------------------------
Makes the optimised photo copies used by the DGS Album (/about/album),
the About culture section and the photo heroes, from the single photo
list in js/main.js (DGS_PHOTO_LIBRARY).

For every entry it downloads `src` once and writes:

  images/album/<slug>.webp        longest edge 2000px  (lightbox, heroes)
  images/album/thumb/<slug>.webp  longest edge 960px   (grids and strips)

Existing files are skipped, so re-running after adding a photo only
builds the new one. Pass --force to rebuild everything. Requires Pillow.

  python scripts/build-album-images.py
  python scripts/build-album-images.py --force
"""
import io
import os
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN_JS = os.path.join(ROOT, 'js', 'main.js')
OUT_FULL = os.path.join(ROOT, 'images', 'album')
OUT_THUMB = os.path.join(OUT_FULL, 'thumb')

SIZES = ((OUT_FULL, 2000, 80), (OUT_THUMB, 960, 78))  # (dir, longest edge, WebP quality)
ENTRY_RE = re.compile(r"\{\s*slug:\s*'([a-z0-9-]+)',\s*src:\s*'([^']+)'")


def entries():
    with open(MAIN_JS, encoding='utf-8') as f:
        text = f.read()
    start = text.index('var DGS_PHOTO_LIBRARY = [')
    end = text.index('];', start)
    return ENTRY_RE.findall(text[start:end])


def build(entry, force):
    slug, src = entry
    targets = [(os.path.join(d, slug + '.webp'), edge, q) for d, edge, q in SIZES]
    if not force and all(os.path.exists(t) for t, _, _ in targets):
        return slug, 'skipped'
    req = urllib.request.Request(src, headers={'User-Agent': 'dgs-album-builder'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    for path, edge, quality in targets:
        copy = img.copy()
        copy.thumbnail((edge, edge), Image.LANCZOS)
        copy.save(path, 'WEBP', quality=quality, method=6)
    return slug, '%dx%d -> %s' % (img.width, img.height, ', '.join(
        '%d KB' % (os.path.getsize(t) // 1024) for t, _, _ in targets))


def main():
    force = '--force' in sys.argv
    os.makedirs(OUT_THUMB, exist_ok=True)
    items = entries()
    with ThreadPoolExecutor(max_workers=6) as pool:
        for slug, status in pool.map(lambda e: build(e, force), items):
            print('%-40s %s' % (slug, status))
    print('%d photos' % len(items))


if __name__ == '__main__':
    main()
