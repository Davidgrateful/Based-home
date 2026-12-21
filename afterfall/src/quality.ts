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
export const Q_LOW = p.has("low") || (Q_TOUCH && !p.has("high"));
export const Q_HIGH = !Q_LOW && !p.has("med");
