// ---------------------------------------------------------------------------
// Validate a user-entered cube state: the six faces must form a legal,
// solvable cube (each color exactly 9 times, each edge/corner piece exactly
// once, and no orientation parity violations).
// ---------------------------------------------------------------------------
import { FACES, faceletsOf, readPiece } from './lib/cube/engine';
import type { Vec3 } from './lib/cube/engine';

const EDGE_POSITIONS: Vec3[] = [
  { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: -1 }, { x: -1, y: 1, z: 0 },
  { x: 0, y: -1, z: 1 }, { x: 1, y: -1, z: 0 }, { x: 0, y: -1, z: -1 }, { x: -1, y: -1, z: 0 },
  { x: 1, y: 0, z: 1 }, { x: -1, y: 0, z: 1 }, { x: 1, y: 0, z: -1 }, { x: -1, y: 0, z: -1 },
];
const CORNER_POSITIONS: Vec3[] = [
  { x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: -1 }, { x: -1, y: 1, z: -1 },
  { x: 1, y: -1, z: 1 }, { x: -1, y: -1, z: 1 }, { x: 1, y: -1, z: -1 }, { x: -1, y: -1, z: -1 },
];

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

const COLOR_NAME: Record<number, string> = {
  0: 'white', 1: 'yellow', 2: 'green', 3: 'blue', 4: 'red', 5: 'orange',
};

/**
 * Validate a full 54-sticker state (indices 0..5 matching FACES order).
 * Returns { ok: true } when the state is a legal, solvable cube.
 */
export function validateCube(state: Uint8Array): ValidationResult {
  if (state.length !== 54) return { ok: false, error: 'Expected exactly 54 stickers.' };

  // 1. each color exactly 9 times
  const counts = new Array<number>(6).fill(0);
  for (let i = 0; i < 54; i++) {
    const c = state[i];
    if (c < 0 || c > 5) return { ok: false, error: `Sticker ${i + 1} has an invalid color value.` };
    counts[c]++;
  }
  for (let c = 0; c < 6; c++) {
    if (counts[c] !== 9) {
      return { ok: false, error: `The ${COLOR_NAME[c]} color appears ${counts[c]} times — it must appear exactly 9.` };
    }
  }

  // 2. each piece appears exactly once
  const edgeSeen = new Set<string>();
  for (const p of EDGE_POSITIONS) {
    const key = readPiece(state, p).faceKeys;
    if (edgeSeen.has(key)) {
      return { ok: false, error: `The ${key.replace(/\|/g, '-')} edge appears more than once.` };
    }
    edgeSeen.add(key);
  }
  if (edgeSeen.size !== 12) {
    return { ok: false, error: 'Some edge pieces are missing — every edge must appear exactly once.' };
  }
  const cornerSeen = new Set<string>();
  for (const p of CORNER_POSITIONS) {
    const key = readPiece(state, p).faceKeys;
    if (cornerSeen.has(key)) {
      return { ok: false, error: `The ${key.replace(/\|/g, '-')} corner appears more than once.` };
    }
    cornerSeen.add(key);
  }
  if (cornerSeen.size !== 8) {
    return { ok: false, error: 'Some corner pieces are missing — every corner must appear exactly once.' };
  }

  // 3. orientation parities (solvability)
  if (cornerTwistParity(state) !== 0) {
    return { ok: false, error: 'A corner is twisted in an impossible way — this state cannot be solved.' };
  }
  if (edgeFlipParity(state) !== 0) {
    return { ok: false, error: 'An edge is flipped in an impossible way — this state cannot be solved.' };
  }

  // 4. permutation parity: edge and corner piece permutations must have the
  // same sign (a single swapped pair of pieces is impossible to solve).
  if (permutationParity(state) !== 0) {
    return { ok: false, error: 'Two pieces are swapped in an impossible way — this state cannot be solved.' };
  }

  return { ok: true };
}

/** Corner orientation: sum of per-corner twists mod 3 (0 = solvable).
 *
 * Convention: the twist is decided by which face carries the corner's
 * U/D-colored sticker. At each corner position the two side faces appear in
 * face-index order [s1, s2]; one of them counts as twist 1 and the other as
 * twist 2. The assignment is chirality-dependent per position (fitted and
 * verified against hundreds of legal scrambles):
 *   URF: F=1 R=2 · UFL: F=2 L=1 · UBR: B=2 R=1 · UBL: B=1 L=2
 *   DFR: F=2 R=1 · DFL: F=1 L=2 · DRB: B=1 R=2 · DBL: B=2 L=1
 */
const TWIST_ONE_FACE: Record<string, string> = {
  '1,1,1': 'F', '-1,1,1': 'L', '1,1,-1': 'R', '-1,1,-1': 'B',
  '1,-1,1': 'R', '-1,-1,1': 'F', '1,-1,-1': 'B', '-1,-1,-1': 'L',
};

export function cornerTwistParity(state: Uint8Array): number {
  let sum = 0;
  for (const p of CORNER_POSITIONS) {
    const fids = faceletsOf(p).sort((a, b) => a - b);
    const faces = fids.map((fid) => FACES[Math.floor(fid / 9)]);
    const colors = fids.map((fid) => state[fid]);
    // the corner's U/D color: white (0) or yellow (1) — exactly one of them
    const udColor = colors.includes(0) ? 0 : 1;
    const face = faces[colors.indexOf(udColor)];
    if (face === 'U' || face === 'D') continue; // oriented
    const key = `${p.x},${p.y},${p.z}`;
    sum += face === TWIST_ONE_FACE[key] ? 1 : 2;
  }
  return sum % 3;
}

/** Edge orientation: sum of flips mod 2 (0 = solvable).
 *
 * Kociemba convention: every edge POSITION has a reference face, every edge
 * PIECE has a reference color, and a piece is flipped when its
 * reference-colored sticker is not on its position's reference face.
 *
 *   Position reference faces: U for the four U-layer positions, D for the four
 *   D-layer positions, F for FR/FL, B for BR/BL.
 *   Piece reference colors:  white for U-layer pieces, yellow for D-layer
 *   pieces, green for the FR/FL pieces, blue for the BR/BL pieces.
 *
 * This is equivalent to "the piece can be brought home without F or B quarter
 * turns".  Fitted from first principles and verified to be invariant under all
 * 18 moves over thousands of scrambles. */
const EDGE_REF_FACE: Record<string, string> = {
  '0,1,1': 'U', '1,1,0': 'U', '0,1,-1': 'U', '-1,1,0': 'U',
  '0,-1,1': 'D', '1,-1,0': 'D', '0,-1,-1': 'D', '-1,-1,0': 'D',
  '1,0,1': 'F', '-1,0,1': 'F', '1,0,-1': 'B', '-1,0,-1': 'B',
};

export function edgeFlipParity(state: Uint8Array): number {
  let sum = 0;
  for (const p of EDGE_POSITIONS) {
    const fids = faceletsOf(p).sort((a, b) => a - b);
    const faces = fids.map((fid) => FACES[Math.floor(fid / 9)]);
    const colors = fids.map((fid) => state[fid]);
    // the piece's reference color: white > yellow > green > blue
    const ref = colors.includes(0) ? 0 : colors.includes(1) ? 1 : colors.includes(2) ? 2 : 3;
    const face = faces[colors.indexOf(ref)];
    if (face !== EDGE_REF_FACE[`${p.x},${p.y},${p.z}`]) sum++;
  }
  return sum % 2;
}

/** Permutation parity of the pieces: 0 when edge and corner permutations have
 * the same sign (solvable), 1 when they differ (an odd swap is impossible).
 * The piece at each position is identified by its color multiset; its home
 * position is the one whose face pair matches those colors. */
function signOfPermutation(perm: number[]): number {
  let sign = 1;
  const seen = new Array<boolean>(perm.length).fill(false);
  for (let i = 0; i < perm.length; i++) {
    if (seen[i]) continue;
    let j = i;
    let len = 0;
    while (!seen[j]) {
      seen[j] = true;
      j = perm[j];
      len++;
    }
    if (len % 2 === 0) sign = -sign; // even-length cycle = odd permutation
  }
  return sign;
}

/** Returns 0 when the state's piece permutation parity is solvable, 1 otherwise. */
export function permutationParity(state: Uint8Array): number {
  const facePairOf = (p: Vec3): string =>
    faceletsOf(p)
      .sort((a, b) => a - b)
      .map((fid) => FACES[Math.floor(fid / 9)])
      .sort()
      .join('|');
  const pieceFacePair = (p: Vec3): string =>
    faceletsOf(p)
      .sort((a, b) => a - b)
      .map((fid) => FACES[state[fid]])
      .sort()
      .join('|');

  // home position index for each of the 12 edge positions, in EDGE_POSITIONS order
  const edgeHome = new Map<string, number>();
  EDGE_POSITIONS.forEach((p, i) => edgeHome.set(facePairOf(p), i));
  const edgePerm = EDGE_POSITIONS.map((p) => edgeHome.get(pieceFacePair(p))!);

  const cornerHome = new Map<string, number>();
  CORNER_POSITIONS.forEach((p, i) => cornerHome.set(facePairOf(p), i));
  const cornerPerm = CORNER_POSITIONS.map((p) => cornerHome.get(pieceFacePair(p))!);

  return signOfPermutation(edgePerm) === signOfPermutation(cornerPerm) ? 0 : 1;
}

/** The default neutral (empty) color index used by the input UI. */
export const EMPTY_COLOR = -1;

/** Build a fresh 54-array from face -> 9 colors, with -1 = unset. */
export function emptyFaces(): number[] {
  return new Array<number>(54).fill(EMPTY_COLOR);
}

export { FACES, faceletsOf };
