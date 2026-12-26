// Phone texture budget. Phones load the same images as desktop (about 240 MB
// once uploaded), most of which a small screen can't show: detail maps
// (normal, roughness, ...) are cut to 512 px, colour to 1024. Done the moment
// an image arrives, before it reaches the GPU: shrinking a texture already
// uploaded would leave three writing a small image into big storage.
// Desktop is untouched.

import * as THREE from "three";
import { Q_LOW } from "./quality";

const COLOR_CAP = 1024;
const DATA_CAP = 512;
const DATA_SLOTS = ["normalMap", "roughnessMap", "metalnessMap", "aoMap", "bumpMap", "displacementMap", "specularMap", "clearcoatNormalMap", "sheenRoughnessMap"];
const COLOR_SLOTS = ["map", "emissiveMap", "lightMap", "alphaMap"];
const done = new WeakSet<object>();

/** Downscale a freshly loaded (not yet uploaded) texture so its long side is at most `cap`. */
export function shrinkTexture(t: THREE.Texture, cap: number) {
  const src = t.source as object;
  if (done.has(src) || t.userData.keepRes) return;
  const img = t.image as { width?: number; height?: number } | undefined;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  if (!w || !h) return; // not loaded yet
  done.add(src);
  const s = cap / Math.max(w, h);
  if (s >= 1) return;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext("2d");
  if (!g) return;
  g.imageSmoothingQuality = "high";
  g.drawImage(img as CanvasImageSource, 0, 0, c.width, c.height);
  t.image = c; // shared sources (clones) all get the small copy
  t.needsUpdate = true;
}

/** For a parsed model, before it joins the scene: budget every texture by the slot it fills. */
export function budgetModel(root: THREE.Object3D) {
  if (!Q_LOW) return;
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      const r = m as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const k of DATA_SLOTS) if (r[k]?.isTexture) shrinkTexture(r[k]!, DATA_CAP);
      for (const k of COLOR_SLOTS) if (r[k]?.isTexture) shrinkTexture(r[k]!, COLOR_CAP);
    }
  });
}

// Everything loaded through TextureLoader (load and loadAsync). Callers tag
// colour images sRGB only after the load resolves, so the file name tells
// detail maps apart (ez-tree's *_normal_1k.jpg, the ground's *-n.webp, ...).
const DATA_NAME = /normal|rough|metal|_ao[._]|occlusion|height|disp|bump|-n\.|_n\./i;
if (Q_LOW) {
  const P = THREE.TextureLoader.prototype;
  const load = P.load;
  P.load = function (url, onLoad, onProgress, onError) {
    return load.call(
      this,
      url,
      (t) => {
        shrinkTexture(t, DATA_NAME.test(url) ? DATA_CAP : COLOR_CAP);
        onLoad?.(t);
      },
      onProgress,
      onError,
    );
  };
}

const shared = new Map<string, { base: THREE.Texture; uses: THREE.Texture[] }>();
/** One download and one GPU copy of a colour image used in many places; each
 *  caller gets its own clone (own tiling) sharing the image. */
export function sharedTexture(url: string): THREE.Texture {
  let e = shared.get(url);
  if (!e) {
    const uses: THREE.Texture[] = [];
    const base = new THREE.TextureLoader().load(url, () => {
      for (const t of uses) t.needsUpdate = true; // clones made before the image arrived
    });
    base.colorSpace = THREE.SRGBColorSpace;
    e = { base, uses };
    shared.set(url, e);
  }
  const t = e.base.clone(); // shares the image (and its GPU copy)
  if (!e.base.image) t.version = 0; // nothing to upload until the image arrives
  e.uses.push(t);
  return t;
}
