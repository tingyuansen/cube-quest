// ---------------------------------------------------------------------------
// View frames: the physical cube state never changes on a whole-cube rotation
// — only the way we look at it does. The app tracks the current frame (a
// rotation permutation) and maps every user-visible move to the physical move
// with the same visual effect. Algorithm sequences may contain rotation moves
// (x2, y2, y, ...) which compose the frame on the fly.
// ---------------------------------------------------------------------------
import { ALL_MOVES, ROT_PERMS, applyMove, stateHash, solvedState } from './engine';

export type Frame = Int32Array; // a 54-sticker permutation; identity frame = null

export const IDENTITY_FRAME: Frame | null = null;

export function frameState(physical: Uint8Array, frame: Frame | null): Uint8Array {
  if (!frame) return physical;
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[i] = physical[frame[i]];
  return out;
}

export function rotateFrame(frame: Frame | null, rotationName: string): Frame {
  const rot = ROT_PERMS[rotationName];
  if (!frame) return rot;
  const out = new Int32Array(54);
  // compose: out = rot ∘ frame
  for (let i = 0; i < 54; i++) out[i] = frame[rot[i]];
  return out;
}

const CONJUGATE_CACHE = new Map<string, Record<string, string>>();

/**
 * Map a view-frame move to the physical move with the same visual effect.
 * Computed per frame: physical = frame⁻¹ ∘ m ∘ frame. Frames are 180°
 * involutions or 90° rotations; we search the 18 moves for the match.
 */
export function physicalMoveFor(viewMove: string, frame: Frame | null): string {
  if (!frame) return viewMove;
  const key = frameKey(frame);
  let table = CONJUGATE_CACHE.get(key);
  if (!table) {
    table = {};
    const identity = solvedState();
    for (const m of ALL_MOVES) {
      // view after m = frame(physical after) => physical after = frame(m(frame(physical)))
      const after = frameState(applyMove(frameState(identity, frame), m), frame);
      for (const cand of ALL_MOVES) {
        if (stateHash(applyMove(identity, cand)) === stateHash(after)) {
          table[m] = cand;
          break;
        }
      }
    }
    CONJUGATE_CACHE.set(key, table);
  }
  return table[viewMove] ?? viewMove;
}

export function applyUserMove(physical: Uint8Array, frame: Frame | null, viewMove: string): Uint8Array {
  return applyMove(physical, physicalMoveFor(viewMove, frame));
}

function frameKey(frame: Frame): string {
  let h = '';
  for (let i = 0; i < 54; i += 3) {
    h += String.fromCharCode(33 + ((frame[i] + (frame[i + 1] << 3) + (frame[i + 2] << 6)) % 90));
  }
  return h;
}

/** The view move a physical move corresponds to (for displaying history). */
export function viewMoveOf(physicalMove: string, frame: Frame | null): string {
  if (!frame) return physicalMove;
  const key = frameKey(frame);
  let table = CONJUGATE_CACHE.get(key);
  if (!table) {
    physicalMoveFor('U', frame);
    table = CONJUGATE_CACHE.get(key);
  }
  for (const [vm, pm] of Object.entries(table!)) {
    if (pm === physicalMove) return vm;
  }
  return physicalMove;
}
