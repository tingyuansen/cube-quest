// ---------------------------------------------------------------------------
// Drag → move picking, pure and testable.
//
// Gesture model: grab a cubie and drag. The cubie belongs to up to three
// layers (U/R/F for a corner). We consider every layer the cubie sits in and
// pick the move whose *screen* motion best follows the finger. If the grabbed
// cubie lies on the rotation axis (a face center), we use the layer cubie
// nearest the camera as the reference point instead.
// ---------------------------------------------------------------------------
import { TURN_SPECS, rotatePoint } from './lib/cube/engine';
import type { Vec3 } from './lib/cube/engine';

const CUBIE_POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++)
      if (!(x === 0 && y === 0 && z === 0)) CUBIE_POSITIONS.push({ x, y, z });

const AXIS_FACE: Record<string, [string, string]> = {
  x: ['R', 'L'],
  y: ['U', 'D'],
  z: ['F', 'B'],
};

export interface DragContext {
  /** camera right vector (world) */
  right: Vec3;
  /** camera up vector (world) */
  up: Vec3;
  /** camera position (world) */
  cameraPos: Vec3;
}

/**
 * Decide which face move a drag produces.
 * @param hit world-space point where the pointer grabbed the cube
 * @param dx drag delta in screen pixels (positive = right)
 * @param dy drag delta in screen pixels (positive = down)
 * @returns a move like 'U', "R'", 'F2'… or null when the drag is not a turn
 */
export function pickMoveFromDrag(hit: Vec3, dx: number, dy: number, ctx: DragContext): string | null {
  const px = Math.round(hit.x);
  const py = Math.round(hit.y);
  const pz = Math.round(hit.z);
  if (px === 0 && py === 0 && pz === 0) return null;
  const dragLen = Math.hypot(dx, dy);
  if (dragLen < 10) return null;

  const candidates: { move: string; score: number }[] = [];
  for (const axis of ['x', 'y', 'z'] as const) {
    const coord = axis === 'x' ? px : axis === 'y' ? py : pz;
    if (coord !== 1 && coord !== -1) continue; // middle slice — beginner method never turns it
    const [posFace, negFace] = AXIS_FACE[axis];
    const face = coord > 0 ? posFace : negFace;

    // reference point: this cubie, unless it lies on the rotation axis
    // (a face center doesn't move under its own turn) — then use the layer
    // cubie nearest the camera so the finger still has something to follow
    const onAxis =
      (axis === 'x' && py === 0 && pz === 0) ||
      (axis === 'y' && px === 0 && pz === 0) ||
      (axis === 'z' && px === 0 && py === 0);
    let ref: Vec3 = { x: px, y: py, z: pz };
    if (onAxis) {
      let bestD = -Infinity;
      for (const p of CUBIE_POSITIONS) {
        const c = axis === 'x' ? p.x : axis === 'y' ? p.y : p.z;
        if (c !== coord) continue;
        const d = p.x * ctx.cameraPos.x + p.y * ctx.cameraPos.y + p.z * ctx.cameraPos.z;
        if (d > bestD) {
          bestD = d;
          ref = p;
        }
      }
    }

    for (const m of [face, `${face}'`] as const) {
      const spec = TURN_SPECS[m];
      const r = rotatePoint([ref.x, ref.y, ref.z], spec.axis, spec.angle as 90 | -90 | 180);
      const wx = r[0] - ref.x;
      const wy = r[1] - ref.y;
      const wz = r[2] - ref.z;
      // project the world displacement to screen space (right = +x screen, up = -y screen)
      const sx = wx * ctx.right.x + wy * ctx.right.y + wz * ctx.right.z;
      const sy = -(wx * ctx.up.x + wy * ctx.up.y + wz * ctx.up.z);
      candidates.push({ move: m, score: (sx * dx + sy * dy) / dragLen });
    }
  }

  if (candidates.length === 0) return null;
  let best = candidates[0];
  for (const c of candidates) if (c.score > best.score) best = c;
  // the finger must actually follow the motion reasonably well
  return best.score > 0.12 ? best.move : null;
}

/** Convenience: build the drag context from a camera (used by Cube3D). */
export function dragContextFromCamera(
  camera: { position: { x: number; y: number; z: number }; matrixWorld: unknown },
  worldUp: Vec3 = { x: 0, y: 1, z: 0 },
): DragContext {
  const pos = camera.position;
  // forward = direction from camera to origin
  const fx = -pos.x;
  const fy = -pos.y;
  const fz = -pos.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  // right = normalize(cross(forward, worldUp))
  let rx = fy * worldUp.z - fz * worldUp.y;
  let ry = fz * worldUp.x - fx * worldUp.z;
  let rz = fx * worldUp.y - fy * worldUp.x;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  // up = cross(right, forward)
  const ux = ry * (fz / fl) - rz * (fy / fl);
  const uy = rz * (fx / fl) - rx * (fz / fl);
  const uz = rx * (fy / fl) - ry * (fx / fl);
  return {
    right: { x: rx, y: ry, z: rz },
    up: { x: ux, y: uy, z: uz },
    cameraPos: { x: pos.x, y: pos.y, z: pos.z },
  };
}
