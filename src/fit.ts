// ---------------------------------------------------------------------------
// Fitting the cube to the viewport.
//
// A perspective camera's `fov` is VERTICAL, so a tall narrow viewport (a phone
// in portrait) shows far less width than height and the cube spills off the
// sides. We scale the cube down to whichever axis is tighter — never up past
// 1:1, so roomy landscape viewports are left exactly as designed.
//
// Because the cube group is scaled, a raycast hit comes back in world space at
// that scale; `unscaleHit` puts it back into cubie coordinates before the drag
// picker snaps it to a layer.
// ---------------------------------------------------------------------------
import type { Vec3 } from './lib/cube/engine';

/** Half the cube's corner-to-corner reach (|(1.5, 1.5, 1.5)|), plus margin. */
export const CUBE_RADIUS = Math.sqrt(3) * 1.5 + 0.35;

/** The camera's starting distance from the origin. The fit is measured against
 * this fixed reference rather than the live distance, so zooming with the orbit
 * controls still zooms instead of being cancelled out by a rescale. */
export const FIT_DISTANCE = 9.06;

/**
 * The scale to apply to the cube group so it fits a viewport of `width`×`height`
 * seen through a camera with vertical field of view `fov` (degrees).
 * Always in (0, 1]: wide viewports get 1 (no change).
 */
export function fitScale(width: number, height: number, fov: number): number {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const halfHeight = FIT_DISTANCE * Math.tan((fov * Math.PI) / 360);
  const halfWidth = halfHeight * (w / h);
  return Math.min(1, Math.min(halfHeight, halfWidth) / CUBE_RADIUS);
}

/** Convert a world-space raycast hit back into unscaled cubie coordinates. */
export function unscaleHit(hit: Vec3, scale: number): Vec3 {
  const s = scale || 1;
  return { x: hit.x / s, y: hit.y / s, z: hit.z / s };
}
