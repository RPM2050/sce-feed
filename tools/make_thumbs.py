#!/usr/bin/env python3
"""Eng 02 (performance): small copies of product photos for cards and thumbnails – photos/sm/<same name>, 640 px long side.
Only creates missing ones; never deletes. Page falls back to the full photo if a small copy is missing."""
import os, sys
from PIL import Image
src, dst = "photos", "photos/sm"; os.makedirs(dst, exist_ok=True); n = 0
for f in sorted(os.listdir(src)):
    if not f.endswith(".jpg") or os.path.exists(os.path.join(dst, f)): continue
    im = Image.open(os.path.join(src, f)).convert("RGB"); im.thumbnail((640, 640), Image.LANCZOS)
    im.save(os.path.join(dst, f), "JPEG", quality=78, progressive=True); n += 1
print(f"made {n} small photos")
