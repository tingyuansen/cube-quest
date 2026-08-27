// ---------------------------------------------------------------------------
// Cube engine: pure logic, no rendering.
// State = 54 stickers (Uint8Array), face order U D F B R L, 9 stickers per
// face in row-major order as viewed from outside the face.
// Conventions verified against the `cubejs` npm library in engine.test.ts.
// ---------------------------------------------------------------------------

export type Face = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';
export type ColorName = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'orange';

export const FACES: Face[] = ['U', 'D', 'F', 'B', 'R', 'L'];
export const FACE_INDEX: Record<Face, number> = { U: 0, D: 1, F: 2, B: 3, R: 4, L: 5 };

export const FACE_COLOR: Record<Face, ColorName> = {
  U: 'white',
  D: 'yellow',
  F: 'green',
  B: 'blue',
  R: 'red',
  L: 'orange',
};

export const COLOR_FACE: Record<ColorName, Face> = {
  white: 'U',
  yellow: 'D',
  green: 'F',
  blue: 'B',
  red: 'R',
  orange: 'L',
};

export const OPPOSITE: Record<Face, Face> = {
  U: 'D',
  D: 'U',
  F: 'B',
  B: 'F',
  R: 'L',
  L: 'R',
};

export type ColorIdx = number; // 0..5 matching FACES order

export const NUM_STICKERS = 54;

export function solvedState(): Uint8Array {
  const s = new Uint8Array(NUM_STICKERS);
  for (let f = 0; f < 6; f++) for (let i = 0; i < 9; i++) s[f * 9 + i] = f;
  return s;
}

/** 3D position of sticker (face, r, c). Convention: x right, y up, z toward viewer. */
export function posOf(face: Face, r: number, c: number): [number, number, number] {
  switch (face) {
    case 'U': return [c - 1, 1, r - 1];
    case 'D': return [c - 1, -1, 1 - r];
    case 'F': return [1 - c, 1 - r, 1];
    case 'B': return [c - 1, 1 - r, -1];
    case 'R': return [1, 1 - r, 1 - c];
    case 'L': return [-1, 1 - r, c - 1];
  }
}

/** Rotate a point 90 degrees about an axis. Returns integer coords. */
export function rotatePoint(
  p: [number, number, number],
  axis: 'x' | 'y' | 'z',
  angle: 90 | -90 | 180,
): [number, number, number] {
  const [x, y, z] = p;
  const rad = (angle * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  switch (axis) {
    case 'x': return [x, y * cos - z * sin, y * sin + z * cos];
    case 'y': return [x * cos + z * sin, y, -x * sin + z * cos];
    case 'z': return [x * cos - y * sin, x * sin + y * cos, z];
  }
}

const keyOf = (p: [number, number, number]) => `${p[0]},${p[1]},${p[2]}`;

// facelet index (0..53) of every integer lattice point on the surface
const POS_TO_FACELET: Record<string, number> = {};
for (let f = 0; f < 6; f++) {
  const face = FACES[f];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      POS_TO_FACELET[keyOf(posOf(face, r, c))] = f * 9 + r * 3 + c;
    }
  }
}

// ---------------------------------------------------------------------------
// Moves: axis + signed angle (clockwise as viewed from outside the face).
// Derived and cross-checked against cubejs.
//
// Sticker points get a tiny offset along the face normal so that the two
// stickers of one edge/corner cubie map to distinct 3D points (on the plain
// integer lattice they collapse, e.g. the up- and front-sticker of the UF
// edge both sit at (0,1,1)).
// ---------------------------------------------------------------------------
export type Axis = 'x' | 'y' | 'z';
export interface TurnSpec { axis: Axis; angle: 90 | -90 | 180; face: Face }

export const TURN_SPECS: Record<string, TurnSpec> = {
  U: { axis: 'y', angle: -90, face: 'U' },
  "U'": { axis: 'y', angle: 90, face: 'U' },
  U2: { axis: 'y', angle: 180, face: 'U' },
  D: { axis: 'y', angle: 90, face: 'D' },
  "D'": { axis: 'y', angle: -90, face: 'D' },
  D2: { axis: 'y', angle: 180, face: 'D' },
  R: { axis: 'x', angle: -90, face: 'R' },
  "R'": { axis: 'x', angle: 90, face: 'R' },
  R2: { axis: 'x', angle: 180, face: 'R' },
  L: { axis: 'x', angle: 90, face: 'L' },
  "L'": { axis: 'x', angle: -90, face: 'L' },
  L2: { axis: 'x', angle: 180, face: 'L' },
  F: { axis: 'z', angle: -90, face: 'F' },
  "F'": { axis: 'z', angle: 90, face: 'F' },
  F2: { axis: 'z', angle: 180, face: 'F' },
  B: { axis: 'z', angle: 90, face: 'B' },
  "B'": { axis: 'z', angle: -90, face: 'B' },
  B2: { axis: 'z', angle: 180, face: 'B' },
};

// All angles are WCA-standard: clockwise as viewed from outside that face.
// Verified against both the `cubejs` and `cubing.js` libraries:
// F cycles URF->DFR->DLF->UFL (edges UF->FR->DF->FL), B cycles
// UBR->ULB->DBL->DRB (edges UB->BR->DB->BL).
export const ALL_MOVES: string[] = Object.keys(TURN_SPECS);

const NORMAL: Record<Face, [number, number, number]> = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

const EPS = 0.013;

function stickerPoint(face: Face, r: number, c: number): [number, number, number] {
  const p = posOf(face, r, c);
  const n = NORMAL[face];
  return [p[0] + n[0] * EPS, p[1] + n[1] * EPS, p[2] + n[2] * EPS];
}

/** Inverse of stickerPoint: locate the facelet whose offset point matches p. */
function faceletFromPoint(p: [number, number, number]): number {
  const [x, y, z] = p;
  // A sticker of face f sits at normalCoord = 1 + EPS (strictly above the
  // plane). Stickers of other faces have integer coordinates there.
  const onPlus = (a: number) => a > 1 && a - 1 < 2 * EPS;
  const onMinus = (a: number) => a < -1 && -1 - a < 2 * EPS;
  let face: Face;
  let a: number; // in-face coordinate 1
  let b: number; // in-face coordinate 2
  if (onPlus(y)) { face = 'U'; a = x; b = z; }
  else if (onMinus(y)) { face = 'D'; a = x; b = z; }
  else if (onPlus(z)) { face = 'F'; a = x; b = y; }
  else if (onMinus(z)) { face = 'B'; a = x; b = y; }
  else if (onPlus(x)) { face = 'R'; a = y; b = z; }
  else { face = 'L'; a = y; b = z; }
  const ai = Math.round(a);
  const bi = Math.round(b);
  let r: number;
  let c: number;
  switch (face) {
    case 'U': r = bi + 1; c = ai + 1; break; // x = c-1, z = r-1
    case 'D': r = 1 - bi; c = ai + 1; break; // x = c-1, z = 1-r
    case 'F': r = 1 - bi; c = 1 - ai; break; // x = 1-c, y = 1-r
    case 'B': r = 1 - bi; c = ai + 1; break; // x = c-1, y = 1-r
    case 'R': r = 1 - ai; c = 1 - bi; break; // y = 1-r, z = 1-c
    case 'L': r = 1 - ai; c = bi + 1; break; // y = 1-r, z = c-1
  }
  return FACE_INDEX[face] * 9 + r * 3 + c;
}

/** For each move: permutation such that next[i] = cur[perm[i]]. */
const MOVE_PERMS: Record<string, Int32Array> = {};
for (const name of ALL_MOVES) {
  const spec = TURN_SPECS[name];
  const invAngle = (spec.angle === 180 ? 180 : -spec.angle) as 90 | -90 | 180;
  const perm = new Int32Array(NUM_STICKERS);
  for (let i = 0; i < NUM_STICKERS; i++) {
    const face = FACES[Math.floor(i / 9)];
    const idx = i % 9;
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    const p = stickerPoint(face, r, c);
    // Only stickers in the turned layer move (coordinate ≈ +1 or -1 on the axis).
    const layerCoord = spec.axis === 'x' ? p[0] : spec.axis === 'y' ? p[1] : p[2];
    const layerSign = ['U', 'R', 'F'].includes(spec.face) ? 1 : -1;
    if (Math.abs(layerCoord - layerSign) < 0.5) {
      const q = rotatePoint(p, spec.axis, invAngle);
      perm[i] = faceletFromPoint(q);
    } else {
      perm[i] = i;
    }
  }
  MOVE_PERMS[name] = perm;
}

export function applyMove(state: Uint8Array, move: string): Uint8Array {
  const perm = MOVE_PERMS[move];
  const next = new Uint8Array(NUM_STICKERS);
  for (let i = 0; i < NUM_STICKERS; i++) next[i] = state[perm[i]];
  return next;
}

// ---------------------------------------------------------------------------
// Whole-cube rotations (x, y, z and their inverses/doubles). These rotate all
// 54 stickers about an axis. Used for the "flip the cube" step in the lesson.
// ---------------------------------------------------------------------------
const ROT_SPECS: Record<string, { axis: Axis; angle: 90 | -90 | 180 }> = {
  x: { axis: 'x', angle: -90 },
  "x'": { axis: 'x', angle: 90 },
  x2: { axis: 'x', angle: 180 },
  y: { axis: 'y', angle: -90 },
  "y'": { axis: 'y', angle: 90 },
  y2: { axis: 'y', angle: 180 },
  z: { axis: 'z', angle: 90 },
  "z'": { axis: 'z', angle: -90 },
  z2: { axis: 'z', angle: 180 },
};

export const ROT_PERMS: Record<string, Int32Array> = {};
for (const name of Object.keys(ROT_SPECS)) {
  const spec = ROT_SPECS[name];
  const invAngle = (spec.angle === 180 ? 180 : -spec.angle) as 90 | -90 | 180;
  const perm = new Int32Array(NUM_STICKERS);
  for (let i = 0; i < NUM_STICKERS; i++) {
    const face = FACES[Math.floor(i / 9)];
    const idx = i % 9;
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    perm[i] = faceletFromPoint(rotatePoint(stickerPoint(face, r, c), spec.axis, invAngle));
  }
  ROT_PERMS[name] = perm;
}

export function applyRotation(state: Uint8Array, name: string): Uint8Array {
  const perm = ROT_PERMS[name];
  const next = new Uint8Array(NUM_STICKERS);
  for (let i = 0; i < NUM_STICKERS; i++) next[i] = state[perm[i]];
  return next;
}

/** Apply a sequence of moves (e.g. "R U R' U'"), including cube rotations (x2). */
export function applyAlg(state: Uint8Array, alg: string): Uint8Array {
  let s = state;
  for (const m of parseAlg(alg)) {
    s = m in ROT_SPECS ? applyRotation(s, m) : applyMove(s, m);
  }
  return s;
}

export function parseAlg(alg: string): string[] {
  const tokens = alg.trim().split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    if (!(t in TURN_SPECS) && !(t in ROT_SPECS)) throw new Error(`Unknown move: ${t}`);
  }
  return tokens;
}

/**
 * Cancel and combine neighbouring turns of the same face.
 *
 * Plans are built by gluing a setup turn onto a known trick, and sometimes one
 * trick onto another, so they routinely come out containing "U U'" or "R' R" —
 * the coach undoing the turn it just asked for. That reads as the coach
 * changing its mind, and it is pure wasted effort for the learner.
 *
 * Turns of one face form a cycle of four, so neighbouring turns of the same
 * face just add up: U + U = U2, U2 + U = U', U + U' = nothing. Removing a pair
 * can bring two more together ("R U U' R'" collapses the whole way), so this
 * repeats until nothing changes. Every step preserves the cube exactly, so a
 * simplified plan always still works.
 */
export function simplifyMoves(seq: string[]): string[] {
  const amountOf = (m: string): number => (m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1);
  const symbolOf = (m: string): string => m[0];
  const build = (sym: string, amt: number): string =>
    amt === 1 ? sym : amt === 2 ? `${sym}2` : `${sym}'`;

  let out = seq.filter((m) => m.length > 0);
  for (;;) {
    const next: string[] = [];
    let changed = false;
    for (const move of out) {
      const prev = next[next.length - 1];
      if (prev && symbolOf(prev) === symbolOf(move)) {
        const total = (amountOf(prev) + amountOf(move)) % 4;
        next.pop();
        changed = true;
        if (total !== 0) next.push(build(symbolOf(move), total));
        continue;
      }
      next.push(move);
    }
    out = next;
    if (!changed) return out;
  }
}

export function inverseAlg(alg: string): string {
  return parseAlg(alg)
    .slice()
    .reverse()
    .map((m) => (m.length === 1 ? `${m}'` : m.length === 2 && m[1] === '2' ? m : m[0]))
    .join(' ');
}

export function stateHash(state: Uint8Array): string {
  let h = '';
  for (let i = 0; i < NUM_STICKERS; i += 3) {
    h += String.fromCharCode(33 + state[i] + (state[i + 1] << 3) + (state[i + 2] << 6));
  }
  return h;
}

export function isSolved(state: Uint8Array): boolean {
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 9; i++) {
      if (state[f * 9 + i] !== f) return false;
    }
  }
  return true;
}

/** WCA-ish random scramble: 20-25 moves, never same face twice in a row. */
export function randomScramble(): string[] {
  const len = 20 + Math.floor(Math.random() * 6);
  const out: string[] = [];
  let lastFace = '';
  for (let i = 0; i < len; i++) {
    let face = FACES[Math.floor(Math.random() * 6)];
    while (face === lastFace || face === OPPOSITE[lastFace as Face]) {
      face = FACES[Math.floor(Math.random() * 6)];
    }
    const suffix = ['', "'", '2'][Math.floor(Math.random() * 3)];
    out.push(face + suffix);
    lastFace = face;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Piece-level helpers (for solving logic, hints, detection).
// ---------------------------------------------------------------------------

export interface Vec3 { x: number; y: number; z: number }
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** The 12 edge positions and 8 corner positions (as integer lattice points). */
export const EDGE_POSITIONS: Vec3[] = [
  v(0, 1, 1), v(1, 1, 0), v(0, 1, -1), v(-1, 1, 0), // UF UR UB UL
  v(0, -1, 1), v(1, -1, 0), v(0, -1, -1), v(-1, -1, 0), // DF DR DB DL
  v(1, 0, 1), v(-1, 0, 1), v(1, 0, -1), v(-1, 0, -1), // FR FL BR BL
];
export const CORNER_POSITIONS: Vec3[] = [
  v(1, 1, 1), v(-1, 1, 1), v(1, 1, -1), v(-1, 1, -1), // UFR UFL UBR UBL
  v(1, -1, 1), v(-1, -1, 1), v(1, -1, -1), v(-1, -1, -1), // DFR DFL DBR DBL
];

export type PieceKind = 'corner' | 'edge';

/** Facelet indices covered by a position (2 for edges, 3 for corners), in canonical order. */
export function faceletsOf(pos: Vec3): number[] {
  const out: number[] = [];
  for (const face of FACES) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p = posOf(face, r, c);
        if (p[0] === pos.x && p[1] === pos.y && p[2] === pos.z) {
          out.push(FACE_INDEX[face] * 9 + r * 3 + c);
        }
      }
    }
  }
  return out.sort((a, b) => a - b);
}

const FACELET_CACHE = new Map<string, number[]>();
export function faceletsOfCached(pos: Vec3): number[] {
  const k = `${pos.x},${pos.y},${pos.z}`;
  let c = FACELET_CACHE.get(k);
  if (!c) {
    c = faceletsOf(pos);
    FACELET_CACHE.set(k, c);
  }
  return c;
}

export interface Piece {
  kind: PieceKind;
  colors: ColorName[]; // in canonical facelet order
  faceKeys: string; // sorted color key, e.g. "green|white"
}

export function readPiece(state: Uint8Array, pos: Vec3): Piece {
  const fids = faceletsOfCached(pos);
  const colorIdx = fids.map((fid) => state[fid]);
  return {
    kind: fids.length === 2 ? 'edge' : 'corner',
    colors: colorIdx.map((ci) => FACE_COLOR[FACES[ci]]),
    faceKeys: colorIdx
      .map((ci) => FACE_COLOR[FACES[ci]])
      .sort()
      .join('|'),
  };
}

export interface PieceInfo extends Piece {
  pos: Vec3;
  /** true when the piece sits in its home position with home orientation */
  solved: boolean;
  home: Vec3;
}

/** Map sorted-color-key -> home position, computed from the solved state. */
export const HOME_BY_KEY: Record<string, Vec3> = (() => {
  const map: Record<string, Vec3> = {};
  const s = solvedState();
  for (const pos of [...EDGE_POSITIONS, ...CORNER_POSITIONS]) {
    const p = readPiece(s, pos);
    map[p.faceKeys] = pos;
  }
  return map;
})();

export function pieceSolved(state: Uint8Array, pos: Vec3): boolean {
  const fids = faceletsOfCached(pos);
  for (let i = 0; i < fids.length; i++) {
    const fid = fids[i];
    if (state[fid] !== Math.floor(fid / 9)) return false;
  }
  return true;
}

export function describePiece(piece: Piece): string {
  return piece.colors.join('-');
}

export function colorName(state: Uint8Array, face: Face): ColorName {
  return FACE_COLOR[FACES[state[FACE_INDEX[face] * 9 + 4]]];
}
