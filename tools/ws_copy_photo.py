"""Copy ONE Catalog Workshop upload that Rob approved for website use to the test site (Eng 02, Rob Dec 17 18:39).
Usage: python3 tools/ws_copy_photo.py <downloaded image file> <asset id>
Writes preview/wsphotos/<content hash>.jpg: max 1600 px, JPEG q82, ALL metadata removed (EXIF incl. GPS location, camera serials).
The public file name is a hash of the cleaned image, never the private asset id (ChatGPT 805: no asset ids in public URLs).
Only run it for photos the Workshop shows as 'Approved – waiting for test-site copy'; then record pubphotos/<asset id> = {url} in the Workshop."""
import sys, os, re, hashlib, io
from PIL import Image, ImageOps
src, aid = sys.argv[1], sys.argv[2]
if not re.fullmatch(r"[A-Za-z0-9_-]{4,80}", aid): sys.exit("bad asset id")
im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")   # keep the photo the right way up, then drop all metadata
im.thumbnail((1600, 1600))
clean = Image.new("RGB", im.size); clean.paste(im)
buf = io.BytesIO(); clean.save(buf, "JPEG", quality=82, optimize=False)
name = hashlib.sha256(buf.getvalue()).hexdigest()[:20] + ".jpg"
out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "preview", "wsphotos", name)
open(out, "wb").write(buf.getvalue())
print("asset", aid, "->", "https://sce406-preview.pages.dev/wsphotos/" + name, clean.size, len(buf.getvalue()))
