// ---------------------------------------------------------------------------
// Viewer orientation: which physical face is "front", "right", "top", …
// as seen from the current camera. As the user orbits the cube, these words
// follow the camera, so the coach's instructions always refer to what the
// user is actually looking at.
//
// Convention: "top" and "bottom" stay fixed to U/D (the beginner method is
// built around them); the four side faces are assigned by the camera.
// ---------------------------------------------------------------------------
import type { Vec3 } from './lib/cube/engine';

export type FaceName = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';

export interface ViewerState {
  front: FaceName;
  back: FaceName;
  left: FaceName;
  right: FaceName;
  top: FaceName;
  bottom: FaceName;
}

const OPPOSITE: Record<FaceName, FaceName> = { U: 'D', D: 'U', F: 'B', B: 'F', R: 'L', L: 'R' };
const NORMAL: Record<FaceName, [number, number, number]> = {
  U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0],
};
const SIDES: FaceName[] = ['F', 'B', 'R', 'L'];

let state: ViewerState = { front: 'F', back: 'B', left: 'L', right: 'R', top: 'U', bottom: 'D' };
const listeners = new Set<() => void>();

function key(s: ViewerState): string {
  return `${s.front}${s.back}${s.left}${s.right}${s.top}${s.bottom}`;
}

/** Update the mapping from the camera's position/right/up vectors (world). */
export function updateViewer(
  cameraPos: Vec3,
  cameraRight: Vec3,
  cameraUp: Vec3,
): void {
  // the face facing the camera is the side whose outward normal best aligns
  // with the camera position (the viewer looks from the camera toward origin)
  const dirX = cameraPos.x;
  const dirY = cameraPos.y;
  const dirZ = cameraPos.z;
  const len = Math.hypot(dirX, dirY, dirZ) || 1;

  const sideScore = (f: FaceName, vx: number, vy: number, vz: number) => {
    const n = NORMAL[f];
    return (n[0] * vx + n[1] * vy + n[2] * vz) / len;
  };

  // front = the side face most aligned with the camera direction
  let front: FaceName = 'F';
  let best = -Infinity;
  for (const f of SIDES) {
    const d = sideScore(f, dirX, dirY, dirZ);
    if (d > best) {
      best = d;
      front = f;
    }
  }
  const back = OPPOSITE[front];

  // right = the side face most aligned with the camera's right vector
  let right: FaceName = 'R';
  best = -Infinity;
  const rl = Math.hypot(cameraRight.x, cameraRight.y, cameraRight.z) || 1;
  for (const f of SIDES) {
    const n = NORMAL[f];
    const d = (n[0] * cameraRight.x + n[1] * cameraRight.y + n[2] * cameraRight.z) / rl;
    if (d > best) {
      best = d;
      right = f;
    }
  }
  const left = OPPOSITE[right];

  // top/bottom follow the camera's up vector when it is meaningful, else U/D
  let top: FaceName = 'U';
  let bottom: FaceName = 'D';
  const upLen = Math.hypot(cameraUp.x, cameraUp.y, cameraUp.z) || 1;
  const upY = cameraUp.y / upLen;
  if (upY < -0.5) {
    top = 'D';
    bottom = 'U';
  }

  const next: ViewerState = { front, back, left, right, top, bottom };
  if (key(next) !== key(state)) {
    state = next;
    for (const l of listeners) l();
  }
}

export function getViewerState(): ViewerState {
  return state;
}

export function subscribeViewer(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The viewer's word for a physical face. */
export function faceWord(f: FaceName): string {
  switch (f) {
    case state.front: return 'front';
    case state.back: return 'back';
    case state.left: return 'left';
    case state.right: return 'right';
    case state.top: return 'top';
    case state.bottom: return 'bottom';
    default: return 'front';
  }
}

const PHYSICAL_BY_WORD: Record<string, FaceName> = {
  front: 'F', back: 'B', left: 'L', right: 'R', top: 'U', bottom: 'D',
};

/** Translate coach text written for the fixed frame (F = front) so that
 * "front/back/left/right/top/bottom" refer to the current view.
 * Single pass — translated words are never re-translated. */
export function translateToViewer(text: string): string {
  return text.replace(/\b(front|back|left|right|top|bottom)\b/g, (word) => {
    const physical = PHYSICAL_BY_WORD[word];
    return faceWord(physical);
  });
}

/** Human description of a move in viewer terms, e.g. "R" -> "turn the right face clockwise". */
export function describeMoveViewer(move: string): string {
  const face = move[0] as FaceName;
  const name = faceWord(face);
  if (move.length === 2 && move[1] === '2') return `turn the ${name} face twice`;
  if (move.endsWith("'")) return `turn the ${name} face counter-clockwise`;
  return `turn the ${name} face clockwise`;
}
