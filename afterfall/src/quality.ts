/**
 * Graphics tiers.
 * - LOW: phones/tablets (or `?low`): no shadows, no post, fewer plants, lower resolution.
 * - HIGH: desktop by default (or `?high` on a phone): 4K shadows, sharper image, denser near field.
 * - `?med` keeps a desktop on the older middle settings for weaker GPUs.
 * Desktops also adapt: if frames run slow for a few seconds, resolution steps down.
 */
const p = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
const COARSE = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const Q_TOUCH = p.has("touch") || COARSE;
/** The choice in Settings (a URL flag still wins). */
const SAVED = (() => {
  try {
    return (JSON.parse(localStorage.getItem("afterfall.settings") ?? "{}").gfx as string) ?? "auto";
  } catch {
    return "auto";
  }
})();
const WANT_HIGH = p.has("high") || (!p.has("low") && SAVED === "high");
export const Q_LOW = p.has("low") || (!WANT_HIGH && (SAVED === "low" || Q_TOUCH));
export const Q_HIGH = !Q_LOW && !p.has("med");
