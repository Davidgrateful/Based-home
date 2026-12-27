"""Surface textures for man-made things (wood, metal, canvas, rock), from
Poly Haven (CC0, https://polyhaven.com). Downloads the 1k JPG maps and
writes 512px WebP to public/world/tex/<set>-{d,n,r}.webp, and prints each
set's mean linear colour and roughness for surface.ts.

    python3 tools/world/textures.py            # every set
    python3 tools/world/textures.py brick      # just these

Normal maps are OpenGL-convention (nor_gl), which is what three.js expects.
"""
import io, json, os, sys, urllib.request
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT = os.path.join(ROOT, "public/world/tex")
SETS = {
    # set id on Poly Haven: our short name
    "weathered_planks": "planks",
    "rusty_painted_metal": "paint",
    "worn_corrugated_iron": "corrugated",
    "denim_fabric": "weave",      # used for its weave (normal/rough) under canvas colour
    "rock_face": "rock",
    "asphalt_02": "asphalt",
    "concrete_wall_007": "concrete",
    "red_brick_03": "brick",
    "white_stucco_02": "stucco",
    "grey_roof_01": "shingle",
}
MAPS = {"Diffuse": "d", "nor_gl": "n", "Rough": "r"}
SIZE = 512

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "afterfall-asset-build"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read()

os.makedirs(OUT, exist_ok=True)
only = set(sys.argv[1:])
for pid, short in SETS.items():
    if only and short not in only:
        continue
    files = json.loads(get(f"https://api.polyhaven.com/files/{pid}"))
    for key, suf in MAPS.items():
        url = files[key]["1k"]["jpg"]["url"]
        im = Image.open(io.BytesIO(get(url))).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
        dst = os.path.join(OUT, f"{short}-{suf}.webp")
        im.save(dst, "WEBP", quality=80 if suf != "n" else 90, method=6)
        print(dst, os.path.getsize(dst) // 1024, "KB")
    # mean linear colour and roughness, for surface.ts AVG
    import numpy as np
    d = np.asarray(Image.open(os.path.join(OUT, f"{short}-d.webp")).convert("RGB"), dtype=np.float64) / 255
    lin = np.where(d <= 0.04045, d / 12.92, ((d + 0.055) / 1.055) ** 2.4).reshape(-1, 3).mean(0)
    r = np.asarray(Image.open(os.path.join(OUT, f"{short}-r.webp")).convert("RGB"), dtype=np.float64)[..., 1].mean() / 255
    print(f"  {short}: [{lin[0]:.4f}, {lin[1]:.4f}, {lin[2]:.4f}, {r:.3f}],")
