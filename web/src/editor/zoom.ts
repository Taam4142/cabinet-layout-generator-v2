/** Zoom limits (px-per-mm) and a clamp helper, shared by the stage and the toolbar. */
export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 8;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** A text smaller than this (px) can't be read. It would only be dust on the drawing, so it is left out. */
export const READABLE_PX = 4;

/** Pixels per mm of a picture of a part (partPicture.ts): never fewer than the screen shows, and in steps, so that a
 *  small zoom doesn't need a new picture. */
export const sharpness = (pxPerMm: number): number => 2 ** (Math.ceil(2 * Math.log2(pxPerMm) - 1e-6) / 2);
