"""Terrain splat layers, from Poly Haven (CC0, https://polyhaven.com).

For each layer, downloads the 1k diffuse, OpenGL normal and displacement maps
and writes two WebPs (colour 1024px, normal 512px) to public/world/ground/:

    <layer>-d.webp   colour in RGB, height (displacement) in A
    <layer>-n.webp   normal (OpenGL convention, what three.js expects)

The height in alpha is what the terrain shader blends on: stones stand
proud of the soil around them, so where two layers meet, the higher one wins
instead of the two fading into mush.

    python3 tools/world/ground.py
"""
import io, json, os
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT = os.path.join(ROOT, "public/world/ground")
LAYERS = {
    # Poly Haven id: our layer name
    "forest_leaves_02": "floor",     # needles, leaves, moss: under the trees
    "aerial_grass_rock": "grass",    # meadow grass with stone showing through
    "forest_ground_04": "dirt",      # bare trodden earth
    "rocks_ground_02": "stony",      # tracks and road shoulders: soil and stones
    "mossy_rock": "rock",            # slopes and cliffs
}
SIZE = 1024  # colour + height
NSIZE = 512  # normals hold up at half size, and halve the download


def get(url):
    import urllib.request
    req = urllib.request.Request(url, headers={"User-Agent": "afterfall-asset-build"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def pick(files, *keys):
    for k in keys:
        if k in files:
            return files[k]["1k"]["jpg"]["url"] if "jpg" in files[k]["1k"] else files[k]["1k"]["png"]["url"]
    raise KeyError(f"none of {keys} in {list(files)}")


os.makedirs(OUT, exist_ok=True)
for pid, name in LAYERS.items():
    files = json.loads(get(f"https://api.polyhaven.com/files/{pid}"))
    col = Image.open(io.BytesIO(get(pick(files, "Diffuse", "diff")))).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    hgt = Image.open(io.BytesIO(get(pick(files, "Displacement", "disp")))).convert("L").resize((SIZE, SIZE), Image.LANCZOS)
    nor = Image.open(io.BytesIO(get(pick(files, "nor_gl")))).convert("RGB").resize((NSIZE, NSIZE), Image.LANCZOS)
    # stretch each height map to the full 0..1 range, so layers compare fairly
    lo, hi = hgt.getextrema()
    if hi > lo:
        hgt = hgt.point(lambda v: int((v - lo) * 255 / (hi - lo)))
    rgba = col.copy()
    rgba.putalpha(hgt)
    d = os.path.join(OUT, f"{name}-d.webp")
    n = os.path.join(OUT, f"{name}-n.webp")
    rgba.save(d, "WEBP", quality=70, method=6)
    nor.save(n, "WEBP", quality=85, method=6)
    print(name, os.path.getsize(d) // 1024, "KB +", os.path.getsize(n) // 1024, "KB")
