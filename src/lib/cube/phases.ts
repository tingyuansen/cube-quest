// ---------------------------------------------------------------------------
// The coach brain: stage/phase definitions with verified solving logic.
//
// Coordinate scheme (fixed orientation, no user cube rotations):
//   - White face = U. Stages 1-2 solve the white cross + corners on the U face.
//   - A whole-cube x2 flip moves white to D; stages 3-7 are then the classic
//     "white down, yellow up" beginner method, so every algorithm matches the
//     standard tutorials.
//
// Every algorithm below is verified against the engine (see coach.test.ts).
// ---------------------------------------------------------------------------
import {
  applyAlg,
  applyRotation,
  readPiece,
  simplifyMoves,
  stateHash,
} from './engine';
import type { Vec3 } from './engine';
import { bfs } from './search';

export type StageId =
  | 'daisy'
  | 'flip'
  | 'cross'
  | 'corners'
  | 'middle'
  | 'yellowCross'
  | 'yellowEdges'
  | 'yellowCornersPos'
  | 'yellowCornersOrient';

export const STAGE_ORDER: StageId[] = [
  'daisy',
  'flip',
  'cross',
  'corners',
  'middle',
  'yellowCross',
  'yellowEdges',
  'yellowCornersPos',
  'yellowCornersOrient',
];

const pos = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

export const U_EDGE_POSITIONS: Vec3[] = [pos(0, 1, 1), pos(1, 1, 0), pos(0, 1, -1), pos(-1, 1, 0)];
export const U_CORNER_POSITIONS: Vec3[] = [pos(1, 1, 1), pos(-1, 1, 1), pos(1, 1, -1), pos(-1, 1, -1)];
export const D_EDGE_POSITIONS: Vec3[] = [pos(0, -1, 1), pos(1, -1, 0), pos(0, -1, -1), pos(-1, -1, 0)];
export const D_CORNER_POSITIONS: Vec3[] = [pos(1, -1, 1), pos(-1, -1, 1), pos(1, -1, -1), pos(-1, -1, -1)];
export const MIDDLE_POSITIONS: Vec3[] = [pos(1, 0, 1), pos(-1, 0, 1), pos(1, 0, -1), pos(-1, 0, -1)];

// ---------------------------------------------------------------------------
// Piece helpers
// ---------------------------------------------------------------------------

/** Human words for a position, e.g. "the front-left of the middle layer". */
export function describePos(p: Vec3): string {
  const layer = p.y === 1 ? 'top' : p.y === -1 ? 'bottom' : 'middle';
  const xw = p.x === 1 ? 'right' : p.x === -1 ? 'left' : '';
  const zw = p.z === 1 ? 'front' : p.z === -1 ? 'back' : '';
  const side = [xw, zw].filter(Boolean).join('-');
  if (side) return `the ${side} of the ${layer} layer`;
  return `the ${layer} layer`;
}

/** The everyday word for a side of the cube. */
export function sideWord(face: string): string {
  switch (face) {
    case 'F': return 'front';
    case 'B': return 'back';
    case 'R': return 'right';
    case 'L': return 'left';
    case 'U': return 'top';
    default: return 'bottom';
  }
}

export function colorWord(color: string): string {
  const map: Record<string, string> = {
    white: 'white', yellow: 'yellow', green: 'green', blue: 'blue', red: 'red', orange: 'orange',
  };
  return map[color] ?? color;
}

const FACE_INDEX_OF: Record<string, number> = { U: 0, D: 1, F: 2, B: 3, R: 4, L: 5 };

function posOf(face: string, r: number, c: number): [number, number, number] {
  switch (face) {
    case 'U': return [c - 1, 1, r - 1];
    case 'D': return [c - 1, -1, 1 - r];
    case 'F': return [1 - c, 1 - r, 1];
    case 'B': return [c - 1, 1 - r, -1];
    case 'R': return [1, 1 - r, 1 - c];
    case 'L': return [-1, 1 - r, c - 1];
    default: return [0, 0, 0];
  }
}

/** Faces covered by a position, in face-index order. */
export function facesAt(p: Vec3): string[] {
  const faces: string[] = [];
  for (const f of ['U', 'D', 'F', 'B', 'R', 'L']) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const q = posOf(f, r, c);
        if (q[0] === p.x && q[1] === p.y && q[2] === p.z) faces.push(f);
      }
    }
  }
  return faces.sort((a, b) => FACE_INDEX_OF[a] - FACE_INDEX_OF[b]);
}

/** Which face the white sticker of the piece at `p` sits on. */
export function whiteFaceAt(state: Uint8Array, p: Vec3): string | null {
  const pc = readPiece(state, p);
  const idx = pc.colors.indexOf('white');
  if (idx < 0) return null;
  return facesAt(p)[idx];
}

export function pieceAt(state: Uint8Array, colorKey: string): Vec3 {
  for (const p of ALL_POSITIONS) {
    if (readPiece(state, p).faceKeys === colorKey) return p;
  }
  return pos(0, 0, 0);
}

const ALL_POSITIONS: Vec3[] = [
  ...U_CORNER_POSITIONS, ...D_CORNER_POSITIONS,
  ...U_EDGE_POSITIONS, ...D_EDGE_POSITIONS, ...MIDDLE_POSITIONS,
];

/** The color of the center sticker on `face`, read from the state. Reading
 * centers from the state instead of hardcoding face->color makes every check
 * frame-aware: after the x2 flip the view has F=blue and B=green, and these
 * checks follow the actual centers automatically. */
export function centerColorOf(s: Uint8Array, face: string): string {
  const p = FACE_CENTER_POS[face];
  return readPiece(s, p).faceKeys;
}

const FACE_CENTER_POS: Record<string, Vec3> = {
  U: pos(0, 1, 0),
  D: pos(0, -1, 0),
  F: pos(0, 0, 1),
  B: pos(0, 0, -1),
  R: pos(1, 0, 0),
  L: pos(-1, 0, 0),
};

/** True when every face is a single color (the cube is solved in ANY
 * orientation — frame-agnostic). This is the final solved check, since after
 * the flip the view of a solved cube has yellow on U, white on D. */
export function cubeSolved(s: Uint8Array): boolean {
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L']) {
    const c = centerColorOf(s, face);
    const center = FACE_CENTER_POS[face];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const q = posOf(face, i, j);
        if (q[0] === center.x && q[1] === center.y && q[2] === center.z) continue;
        const pc = readPiece(s, pos(q[0], q[1], q[2]));
        // the sticker on this face must equal the center color
        const idx = facesAt(pos(q[0], q[1], q[2])).indexOf(face);
        if (pc.colors[idx] !== c) return false;
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Stage goal predicates
// ---------------------------------------------------------------------------

/** White cross: the 4 white edges sit in the D-edge slots, white on D, side color matching. */
export const crossSolved = (s: Uint8Array) =>
  D_EDGE_POSITIONS.every((p) => {
    const pc = readPiece(s, p);
    if (!pc.colors.includes('white') || pc.colors[0] !== 'white') return false;
    const side = pc.colors[1];
    const faces = facesAt(p);
    return side === centerColorOf(s, faces[1]);
  });

/** White corners: the 4 white corners sit in the D-corner slots, white on D,
 * each in its OWN slot (side colors matching the slot's centers). */
export const cornersSolved = (s: Uint8Array) =>
  D_CORNER_POSITIONS.every((p) => {
    const pc = readPiece(s, p);
    if (!pc.colors.includes('white') || pc.colors[0] !== 'white') return false;
    const sideFaces = facesAt(p).filter((f) => f !== 'D');
    const want = sideFaces.map((f) => centerColorOf(s, f)).sort();
    const have = pc.colors.filter((c) => c !== 'white').sort();
    return want.join('|') === have.join('|');
  });

/** Middle layer: every middle edge sits between its two matching centers
 * with correct orientation (frame-aware — the centers are read from the
 * state, not hardcoded). */
export const middleSolved = (s: Uint8Array) =>
  MIDDLE_POSITIONS.every((p) => {
    const pc = readPiece(s, p);
    const faces = facesAt(p);
    return faces.every((f, i) => pc.colors[i] === centerColorOf(s, f));
  });

export const yellowCrossSolved = (s: Uint8Array) =>
  U_EDGE_POSITIONS.every((p) => readPiece(s, p).colors[0] === 'yellow');
/** Yellow edges positioned: each U edge is a yellow edge whose side color
 * matches the center it touches. (Frame-aware.) */
export const yellowEdgesSolved = (s: Uint8Array) =>
  U_EDGE_POSITIONS.every((p) => {
    const pc = readPiece(s, p);
    if (!pc.colors.includes('yellow')) return false;
    const side = pc.colors[0] === 'yellow' ? pc.colors[1] : pc.colors[0];
    const sideFace = facesAt(p)[1];
    return side === centerColorOf(s, sideFace);
  });

/** A corner is "in place" when its two side colors match the two side centers
 * of the position it sits at (twist ignored). Frame-aware — the homes follow
 * the actual centers in the current view. */
export function cornerInPlace(s: Uint8Array, p: Vec3): boolean {
  const pc = readPiece(s, p);
  if (!pc.colors.includes('yellow')) return false;
  const sideFaces = facesAt(p).filter((f) => f !== 'U');
  const want = sideFaces.map((f) => centerColorOf(s, f)).sort();
  const have = pc.colors.filter((c) => c !== 'yellow').sort();
  return want.join('|') === have.join('|');
}

export const yellowCornersPosSolved = (s: Uint8Array) =>
  U_CORNER_POSITIONS.every((p) => cornerInPlace(s, p));

/** Daisy: the 4 white edges sit in the D-edge slots with white on D (any side color). */
export const daisySolved = (s: Uint8Array) =>
  D_EDGE_POSITIONS.every((p) => {
    const pc = readPiece(s, p);
    return pc.colors.includes('white') && pc.colors[0] === 'white';
  });

export const STAGE_SOLVED: Record<StageId, (s: Uint8Array) => boolean> = {
  daisy: daisySolved,
  cross: crossSolved,
  corners: cornersSolved,
  flip: () => true, // the flip stage is driven by the view frame, not the state
  middle: middleSolved,
  yellowCross: yellowCrossSolved,
  yellowEdges: yellowEdgesSolved,
  yellowCornersPos: yellowCornersPosSolved,
  yellowCornersOrient: cubeSolved, // frame-agnostic: any orientation counts
};

// ---------------------------------------------------------------------------
// Verified algorithm constants
// ---------------------------------------------------------------------------


/** Verified corner inserts (generated by BFS, cross-preserving):
 * key = slotName:whiteOn<face at the park position>. */
export const CORNER_INSERTS: Record<string, string> = {
  'DFR:whiteOnU': "U F2 R' F2 R",
  'DFR:whiteOnF': "F' U' F",
  'DFR:whiteOnR': "R U R'",
  'DFL:whiteOnU': "U L2 F' L2 F",
  'DFL:whiteOnF': "F U F'",
  'DFL:whiteOnL': "L' U' L",
  'DBR:whiteOnU': "U R2 B' R2 B",
  'DBR:whiteOnB': "B U B'",
  'DBR:whiteOnR': "R' U' R",
  'DBL:whiteOnU': "U B2 L' B2 L",
  'DBL:whiteOnB': "B' U' B",
  'DBL:whiteOnL': "L U L'",
};

/** What the coach calls each trick out loud. The cubing world's own names are
 * jargon at best ("Sune", "Niklas") and unusable in a children's app at worst —
 * "R U R' U'" is universally nicknamed the "sexy move" — so every trick gets a
 * plain name that says what it does. */
export const ALG_NAMES = {
  yellowCross: 'the Cross Maker',
  sune: 'the Edge Spinner',
  niklas: 'the Corner Swapper',
  twist: 'the Twister',
  insert: 'the Drawer Trick',
} as const;

export const ALGS = {
  /** flips two U edges — yellow cross step (verified: preserves F2L) */
  yellowCross: "F R U R' U' F'",
  /** cycles U edges (UR UB UL), fixes UF — positions yellow edges (verified) */
  sune: "R U R' U R U2 R'",
  /** cycles U corners (UFL UBR UBL), fixes URF — positions yellow corners (verified) */
  niklas: "U R U' L' U R' U' L",
  /** R U R' U' — the cubing world calls this the "sexy move"; here it is the
   * Twister, because that is what it does to a corner and because this app is
   * for children. Swaps (URF DFR)(UBR UBL), cycles (FR UR UB). (verified) */
  twist: "R U R' U'",
  /** twists the corner at URF one step; only touches unsolved territory (verified) */
  twister: "R' D' R D R' D' R D",
  /** middle-layer inserts: park at UF (front sticker matching F center) */
  // middle-layer inserts (classic, white-face-safe)
  insertRight: "U R U' R' U' F' U F",
  insertLeft: "U' L' U L U F U' F'",
  // back slots: the same trick, mirrored to the back
  /* The back slots used to be written as "y2 <front alg> y2" — spinning the
     whole cube twice per insert, which is disorienting to watch and made every
     insert two steps longer. These are the same algorithms with F<->B and
     R<->L swapped, which is exactly what the y2 conjugation was doing.
     Verified equivalent in coach.test.ts. */
  insertBackRight: "U L U' L' U' B' U B",
  insertBackLeft: "U' R' U R U B U' B'",
};

/** For each middle slot: the park position and its insert sequence.
 * FR/FL park at UF; BR/BL park at UB (y2-mirror of the front inserts).
 * Note: y2 maps FR->BL and FL->BR, so the BR slot uses the y2-mirror of the
 * LEFT insert and BL the y2-mirror of the RIGHT insert. */
export const MIDDLE_SLOTS: Record<
  string,
  { slot: Vec3; park: Vec3; parkFace: string; seq: string; name: string }
> = {
  FR: { slot: pos(1, 0, 1), park: pos(0, 1, 1), parkFace: 'F', seq: ALGS.insertRight, name: 'front-right' },
  FL: { slot: pos(-1, 0, 1), park: pos(0, 1, 1), parkFace: 'F', seq: ALGS.insertLeft, name: 'front-left' },
  BR: { slot: pos(1, 0, -1), park: pos(0, 1, -1), parkFace: 'B', seq: ALGS.insertBackLeft, name: 'back-right' },
  BL: { slot: pos(-1, 0, -1), park: pos(0, 1, -1), parkFace: 'B', seq: ALGS.insertBackRight, name: 'back-left' },
};

// ---------------------------------------------------------------------------
// Phase model
// ---------------------------------------------------------------------------

export interface PhaseContext {
  targetKey?: string;
  targetPos?: Vec3;
}

export interface PhaseDef {
  id: string;
  stage: StageId;
  /** target piece color key (for per-piece phases) */
  targetKey?: string;
  /** target slot position (for slot-based phases) */
  targetPos?: Vec3;
  title: string;
  /** plain-language instruction */
  instruction: (s: Uint8Array, ctx: PhaseContext) => string;
  /** the "why" — intuition (hint level 1) */
  concept: string;
  /** state-derived specific hint (hint level 2) */
  specific: (s: Uint8Array, ctx: PhaseContext) => string;
  /** is this phase finished in the current state? */
  done: (s: Uint8Array, ctx: PhaseContext) => boolean;
  /** the coach's suggested next move(s) (hint level 3 / demo).
   * `seq` is the full multi-move plan for the phase; the UI guides one move at a time. */
  nextMove: (s: Uint8Array, ctx: PhaseContext) =>
    | { seq: string[]; note: string }
    | { rotation: 'x2' }
    | null;
}

/** Build the ordered phase list for a stage from a state (targets are dynamic). */
export function phasesForStage(stage: StageId, s: Uint8Array): PhaseDef[] {
  switch (stage) {
    case 'daisy': return daisyPhases(s);
    case 'cross': return crossPhases(s);
    case 'corners': return cornerPhases(s);
    case 'flip': return [flipPhase()];
    case 'middle': return middlePhases(s);
    case 'yellowCross': return [yellowCrossPhase()];
    case 'yellowEdges': return [yellowEdgesPhase()];
    case 'yellowCornersPos': return [yellowCornersPosPhase()];
    case 'yellowCornersOrient': return [yellowCornersOrientPhase()];
  }
}

export function currentStage(s: Uint8Array): StageId | null {
  for (const stage of STAGE_ORDER) {
    if (!STAGE_SOLVED[stage](s)) return stage;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Stage 1: white cross (on the U face)
// ---------------------------------------------------------------------------



const FACE_NEIGHBORS: Record<string, string[]> = {
  F: ['R', 'L'],
  B: ['R', 'L'],
  R: ['F', 'B'],
  L: ['F', 'B'],
  U: ['F', 'B', 'R', 'L'],
  D: ['F', 'B', 'R', 'L'],
};

/** Moves of the faces around a position (plus U/D), optionally with neighbors. */
export function movesAround(p: Vec3, withNeighbors: boolean): string[] {
  const set = ['U', "U'", 'U2', 'D', "D'", 'D2'];
  for (const f of facesAt(p)) {
    if (f === 'U' || f === 'D') continue;
    set.push(f, `${f}'`, `${f}2`);
    if (withNeighbors) {
      for (const n of FACE_NEIGHBORS[f]) set.push(n, `${n}'`, `${n}2`);
    }
  }
  return [...new Set(set)];
}


function sideColorOf(edgeKey: string): string {
  return edgeKey.split('|').find((c) => c !== 'white')!;
}

/** Is the white edge with this color key already correctly dropped at its D slot? */
function crossEdgePlaced(s: Uint8Array, slot: Vec3): boolean {
  const pc = readPiece(s, slot);
  if (!pc.colors.includes('white') || pc.colors[0] !== 'white') return false;
  const side = pc.colors[1];
  const faces = facesAt(slot);
  return side === centerColorOf(s, faces[1]);
}

/** Stage 1: the daisy — bring each white edge to the top, then drop it to the
 * bottom (around the yellow center). Side colors don't matter yet. */
function daisyPhases(s: Uint8Array): PhaseDef[] {
  const whiteEdges = new Set<string>();
  for (const p of ALL_POSITIONS) {
    const pc = readPiece(s, p);
    if (pc.kind === 'edge' && pc.colors.includes('white')) whiteEdges.add(pc.faceKeys);
  }
  const targets = [...whiteEdges]
    .filter((k) => {
      // already dropped (white on D at any D slot)?
      return !D_EDGE_POSITIONS.some((q) => {
        const pc = readPiece(s, q);
        return pc.faceKeys === k && pc.colors[0] === 'white';
      });
    })
    .sort();
  if (targets.length === 0) return [];
  // Only the first target's phases are exposed. Offering all four at once let
  // analyze switch targets after a single move — lifting one white edge often
  // knocks another off the top, so the coach would swap to that one, undo the
  // turn, and swap back forever. One target at a time cannot ping-pong.
  const key = targets[0];
  return [daisyUpPhase(key), daisyDropPhase(key)];
}

function daisyUpPhase(edgeKey: string): PhaseDef {
  const sideColor = sideColorOf(edgeKey);
  const label = colorWord(sideColor);
  const up: PhaseDef = {
    id: `daisy-up-${edgeKey}`,
    stage: 'daisy',
    title: `Find the white and ${label} piece`,
    instruction: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      return `Look for the little piece that is white on one side and ${label} on the other. It is ${describePos(at)}. Let's bring it to the top with the white side pointing at the sky.`;
    },
    concept:
      'We are making a flower on the bottom of the cube: a yellow middle with four white petals around it. Each white piece goes up to the top first, because from up there it can travel anywhere, and then drops straight down into the flower. It does not matter yet which way the other colours point.',
    specific: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.y === 0) return `It is in the middle row, ${describePos(at)}. Turn that side to lift it up.`;
      if (at.y === -1) return `It is down at the bottom, ${describePos(at)}. Turn that side to bring it up.`;
      return `It is on top already, but the white is pointing sideways. It needs one more turn so white points at the sky.`;
    },
    done: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      return at.y === 1 && whiteFaceAt(s, at) === 'U';
    },
    nextMove: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.y === 1 && whiteFaceAt(s, at) === 'U') return null;
      const othersUp = [...new Set([...whiteEdgesOf(s)])].filter((k) => k !== c.targetKey && pieceAt(s, k).y === 1 && whiteFaceAt(s, pieceAt(s, k)) === 'U');
      const res = bfs(
        s,
        (t) => {
          const a2 = pieceAt(t, c.targetKey!);
          return (
            a2.y === 1 &&
            whiteFaceAt(t, a2) === 'U' &&
            othersUp.every((k) => {
              const o = pieceAt(t, k);
              return o.y === 1 && whiteFaceAt(t, o) === 'U';
            })
          );
        },
        { moveSet: movesAround(at, true), maxDepth: 6, nodeCap: 250_000 },
      );
      if (!res) return null;
      return { seq: res.moves, note: `Bring the white and ${label} piece up to the top.` };
    },
  };
  up.targetKey = edgeKey;
  return up;
}

function whiteEdgesOf(s: Uint8Array): string[] {
  const out: string[] = [];
  for (const p of ALL_POSITIONS) {
    const pc = readPiece(s, p);
    if (pc.kind === 'edge' && pc.colors.includes('white')) out.push(pc.faceKeys);
  }
  return out;
}

/** Which top position the piece should be spun to before it is dropped: the
 * first one round the top whose slot below is still empty. Shared by the plan
 * and the wording, so the coach never says "turn the right side" while its own
 * next turn is a spin of the top. */
function daisyDropTarget(s: Uint8Array, at: Vec3): Vec3 {
  const order: Vec3[] = [pos(0, 1, 1), pos(1, 1, 0), pos(0, 1, -1), pos(-1, 1, 0)];
  const startIdx = order.findIndex((q) => q.x === at.x && q.z === at.z);
  if (startIdx < 0) return at;
  for (let k = 0; k < 4; k++) {
    const cand = order[(startIdx + k) % 4];
    const below = readPiece(s, pos(cand.x, -1, cand.z));
    if (!(below.colors.includes('white') && below.colors[0] === 'white')) return cand;
  }
  return at;
}

function daisyDropPhase(edgeKey: string): PhaseDef {
  const sideColor = sideColorOf(edgeKey);
  const label = colorWord(sideColor);
  const drop: PhaseDef = {
    id: `daisy-drop-${edgeKey}`,
    stage: 'daisy',
    title: `Drop the white and ${label} piece down`,
    instruction: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      const target = daisyDropTarget(s, at);
      const w = sideWord(facesAt(target)[1]);
      if (target.x !== at.x || target.z !== at.z) {
        return `First spin the top so this piece sits over an empty space at the bottom. Then turn the ${w} side twice and it will drop in.`;
      }
      return `Now turn the ${w} side all the way round — two turns — and watch the piece fall to the bottom.`;
    },
    concept:
      'Turning a side twice swings the piece straight down to the bottom, and the white side ends up underneath. A yellow piece comes up to take its place, which is fine — yellow belongs up here for now. Just make sure the space below is empty first, or you will knock out a piece you already put in.',
    specific: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      const target = daisyDropTarget(s, at);
      const w = sideWord(facesAt(target)[1]);
      if (target.x !== at.x || target.z !== at.z) {
        return `The space under it is taken. Spin the top first, then turn the ${w} side twice.`;
      }
      return `White is pointing up and the space below is free. Turn the ${w} side twice and it drops.`;
    },
    done: (s, c) => {
      return D_EDGE_POSITIONS.some((q) => {
        const pc = readPiece(s, q);
        return pc.faceKeys === c.targetKey && pc.colors[0] === 'white';
      });
    },
    nextMove: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.y !== 1) return null; // handled by the up phase if it comes back
      const target = daisyDropTarget(s, at);
      const f = facesAt(target)[1];
      const seq: string[] = [];
      const spin = uTurnToward(at, target);
      if (spin) seq.push(spin);
      seq.push(`${f}2`);
      return { seq, note: `The piece drops down to an empty spot at the bottom.` };
    },
  };
  drop.targetKey = edgeKey;
  return drop;
}

function crossPhases(s: Uint8Array): PhaseDef[] {
  const whiteEdges = new Set<string>();
  for (const p of ALL_POSITIONS) {
    const pc = readPiece(s, p);
    if (pc.kind === 'edge' && pc.colors.includes('white')) whiteEdges.add(pc.faceKeys);
  }
  // edges already correctly dropped are done
  const targets = [...whiteEdges]
    .filter((k) => !crossEdgePlaced(s, D_EDGE_POSITIONS.find((q) => centerColorOf(s, facesAt(q)[1]) === sideColorOf(k))!))
    .sort();
  if (targets.length === 0) return [];
  // one target at a time — see daisyPhases for why
  return crossAlignDropPhases(targets[0], 0, s);
}

function crossAlignDropPhases(edgeKey: string, idx: number, s0: Uint8Array): PhaseDef[] {
  const sideColor = sideColorOf(edgeKey);
  const sideFace = ['F', 'B', 'R', 'L'].find((f) => centerColorOf(s0, f) === sideColor)!;
  const label = colorWord(sideColor);

  const dropTarget = D_EDGE_POSITIONS.find((p) => facesAt(p)[1] === sideFace)!;
  const target = U_EDGE_POSITIONS.find((p) => facesAt(p)[1] === sideFace)!;

  // Lining the edge up and dropping it are ONE phase. Split in two, the drop
  // would fire its face turn without checking the edge was actually parked —
  // and since turning a face twice and twice again gets you nowhere, the coach
  // would sit there repeating the same turn for ever.
  const place: PhaseDef = {
    id: `cross-place-${idx}`,
    stage: 'cross',
    title: `Send the white-${label} edge home`,
    instruction: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (!(at.y === 1 && facesAt(at)[1] === sideFace)) {
        return `Spin the top so the white-${label} edge sits right above the ${label} middle.`;
      }
      return `It lines up with the ${label} middle — now turn that side twice and watch it drop.`;
    },
    concept:
      'An edge joins two colours, so it belongs where those two middles meet. Once its colour is sitting above the matching middle, turning that side twice swings it straight down into place. Dropping them early keeps them safe: once an edge is at the bottom, spinning the top can never knock it out.',
    specific: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (!(at.y === 1 && facesAt(at)[1] === sideFace)) {
        return `Spin the top until the ${label} square sits right above the ${label} middle.`;
      }
      return `Turn the ${sideWord(sideFace)} side twice.`;
    },
    done: (s) => crossEdgePlaced(s, dropTarget),
    nextMove: (s, c) => {
      if (crossEdgePlaced(s, dropTarget)) return null;
      const at = pieceAt(s, c.targetKey!);
      if (at.y === 1) {
        const align = uTurnToward(at, target);
        return {
          seq: [...(align ? [align] : []), `${sideFace}2`],
          note: `The white-${label} edge drops into its place.`,
        };
      }
      // Knocked out of the top — fetch it back from wherever it ended up.
      // The daisy stage is never revisited once the cube has been turned over,
      // so this stage has to be able to recover an edge on its own; without
      // this the coach simply ran out of ideas the moment a learner knocked
      // one loose.
      const keep = D_EDGE_POSITIONS.filter((p) => crossEdgePlaced(s, p));
      const res = bfs(
        s,
        (t) => crossEdgePlaced(t, dropTarget) && keep.every((p) => crossEdgePlaced(t, p)),
        { moveSet: movesAround(at, true), maxDepth: 6, nodeCap: 250_000 },
      );
      if (!res || res.moves.length === 0) return null;
      return { seq: res.moves, note: `Bring the white-${label} edge back and drop it home.` };
    },
  };
  place.targetKey = edgeKey;
  return [place];
}



/** The single U turn that moves a piece at `at` (a U-layer position) toward `target`.
 * 'U' moves pieces UF->UL->UB->UR->UF (index -1); "U'" the opposite. */
export function uTurnToward(at: Vec3, target: Vec3): string | null {
  const order: Vec3[] = [pos(0, 1, 1), pos(1, 1, 0), pos(0, 1, -1), pos(-1, 1, 0)];
  const idxOf = (p: Vec3) => order.findIndex((q) => q.x === p.x && q.z === p.z);
  const a = idxOf(at);
  const t = idxOf(target);
  if (a < 0 || t < 0) return 'U';
  // 'U' moves pieces UF->UL->UB->UR->UF (index -1); "U'" the opposite
  const nU = (a - t + 4) % 4; // number of 'U' moves to reach t
  if (nU === 0) return null;
  if (nU === 1) return 'U';
  if (nU === 2) return 'U2';
  return "U'";
}

/** Same, for corners: U turns cycle URF->UFL->UBL->UBR (index +1 under 'U'). */
/** The single top-layer turn that carries the corner at `at` round to `target`,
 * or null when it is already there. A quarter turn each way, U2 for the
 * opposite corner — the exact turn, because callers splice it onto an insert
 * sequence and cannot afford to be one turn short. */
export function uTurnTowardCorner(at: Vec3, target: Vec3): string | null {
  const order: Vec3[] = [pos(1, 1, 1), pos(-1, 1, 1), pos(-1, 1, -1), pos(1, 1, -1)];
  const idxOf = (p: Vec3) => order.findIndex((q) => q.x === p.x && q.z === p.z);
  const a = idxOf(at);
  const t = idxOf(target);
  if (a < 0 || t < 0) return 'U';
  const nU = (t - a + 4) % 4; // 'U' moves index +1 for corners
  if (nU === 0) return null;
  if (nU === 1) return 'U';
  if (nU === 2) return 'U2';
  return "U'";
}

// ---------------------------------------------------------------------------
// Stage 2: white corners (on the U face)
// ---------------------------------------------------------------------------


/** True when all four cross slots hold white-on-D pieces (the cross invariant). */
function crossIntact(t: Uint8Array): boolean {
  return D_EDGE_POSITIONS.every((p) => {
    const pc = readPiece(t, p);
    return pc.colors.includes('white') && pc.colors[0] === 'white';
  });
}


function slotKeyOf(p: Vec3): string {
  if (p.x === 1 && p.z === 1) return 'DFR';
  if (p.x === -1 && p.z === 1) return 'DFL';
  if (p.x === 1 && p.z === -1) return 'DBR';
  return 'DBL';
}

function cornerPhases(s: Uint8Array): PhaseDef[] {
  const targets: string[] = [];
  for (const p of ALL_POSITIONS) {
    const pc = readPiece(s, p);
    if (pc.kind !== 'corner' || !pc.colors.includes('white')) continue;
    // the corner's slot: the D corner where its two side colors meet
    const colors = pc.faceKeys.split('|').filter((c) => c !== 'white');
    const slot = D_CORNER_POSITIONS.find((q) => {
      const faces = facesAt(q).filter((f) => f !== 'D');
      const faceColors = faces.map((f) => centerColorOf(s, f));
      return faceColors.includes(colors[0]) && faceColors.includes(colors[1]);
    });
    if (slot && cornerPlaced(s, slot)) continue;
    if (!targets.includes(pc.faceKeys)) targets.push(pc.faceKeys);
  }
  // Deterministic order (stable across analyzes regardless of piece positions).
  targets.sort();
  // Only expose the first unsolved corner's phases: once it is placed, the
  // next analyze rebuilds the list and moves on. This keeps top-layer turns
  // from fighting between two corners that are both still in the U layer.
  if (targets.length === 0) return [];
  return cornerPiecePhases(targets[0], 0, s);
}

/** Is the white corner with this color key already correctly dropped at its D slot?
 * (The slot must hold THIS corner — white on D and side colors matching.) */
function cornerPlaced(s: Uint8Array, slot: Vec3): boolean {
  const pc = readPiece(s, slot);
  if (!pc.colors.includes('white') || pc.colors[0] !== 'white') return false;
  const sideFaces = facesAt(slot).filter((f) => f !== 'D');
  const want = sideFaces.map((f) => centerColorOf(s, f)).sort();
  const have = pc.colors.filter((c) => c !== 'white').sort();
  return want.join('|') === have.join('|');
}

function cornerPiecePhases(cornerKey: string, idx: number, s0: Uint8Array): PhaseDef[] {
  const colors = cornerKey.split('|').filter((c) => c !== 'white');
  const sideA = colorWord(colors[0]);
  const sideB = colorWord(colors[1]);
  // the corner's D slot: the D-corner position whose two side faces match its colors
  const slot = D_CORNER_POSITIONS.find((p) => {
    const faces = facesAt(p).filter((f) => f !== 'D');
    const faceColors = faces.map((f) => centerColorOf(s0, f));
    return faceColors.includes(colors[0]) && faceColors.includes(colors[1]);
  })!;
  // the U position above the slot (same x, z)
  const parkPos = pos(slot.x, 1, slot.z);

  const bringUp: PhaseDef = {
    id: `corner-up-${idx}`,
    stage: 'corners',
    title: `Fetch the ${sideA}, ${sideB} and white corner`,
    instruction: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      return `Find the fat corner piece with ${sideA}, ${sideB} and white on it. It is ${describePos(at)}. Let's bring it up to the top first.`;
    },
    concept:
      'A corner piece touches three sides at once, so it has three colours and only one place it fits: where those three middles meet. While it is hiding at the bottom you cannot aim it, so the first job is always to bring it up where you can see it.',
    specific: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.y === -1) {
        return `It is stuck at the bottom, ${describePos(at)}. A little out-and-up wiggle pops it onto the top, and nothing you have finished gets broken.`;
      }
      return `It is already on top. Now spin the top to bring it above its home.`;
    },
    done: (s, c) => pieceAt(s, c.targetKey!).y === 1,
    nextMove: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.y === 1) return null;
      // verified extraction: the corner ducks out through the bottom and up
      const ext: Record<string, string> = {
        '1,-1,1': "F' U F", // DFR — verified lifts to URF
        '-1,-1,1': "L' U L", // DFL — verified lifts to UFL
        '1,-1,-1': "R' U R", // DRB — verified lifts to UBR
        '-1,-1,-1': "B' U' B", // DBL — verified lifts to UFL
      };
      const seq = ext[`${at.x},${at.y},${at.z}`];
      if (seq) return { seq: seq.split(' '), note: `The corner ducks out and pops up on the top.` };
      return null;
    },
  };

  // Park and insert are ONE phase, not two. The insert sequences legitimately
  // un-park the corner mid-way (the white-up case is literally "U F2 R' F2 R"),
  // so a separate park phase would see the corner leave its spot, declare
  // itself unfinished, and turn the top layer back — undoing the insert every
  // time. Planning the alignment turn and the insert together makes the whole
  // drop atomic, which is what stops the two from fighting.
  const place: PhaseDef = {
    id: `corner-place-${idx}`,
    stage: 'corners',
    title: `Put the white-${sideA}-${sideB} corner home`,
    instruction: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      const aligned = at.x === parkPos.x && at.z === parkPos.z;
      if (!aligned) {
        return `Spin the top so the white-${sideA}-${sideB} corner sits right above its home — the place where the ${sideA} and ${sideB} middles meet.`;
      }
      return `It is above its home. Now the little trick drops it in, white side down.`;
    },
    concept:
      'Every corner has exactly one home: the place where its three colours meet. Once it is waiting on the top right above that home, a short trick tips it in — the corner slides out, the space opens, and it slides back in the right way round.',
    specific: (s, c) => {
      const at = pieceAt(s, c.targetKey!);
      if (at.x !== parkPos.x || at.z !== parkPos.z) {
        return `Spin the top until the corner sits right above where the ${sideA} and ${sideB} middles meet.`;
      }
      const wf = whiteFaceAt(s, at);
      if (wf === 'U') return `Its white sticker points straight up — that one takes a few extra turns to tip in.`;
      return `Its white sticker points to the ${sideWord(wf ?? 'F')} — a short trick pops it in.`;
    },
    done: (s) => cornerPlaced(s, slot),
    nextMove: (s, c) => {
      if (cornerPlaced(s, slot)) return null;
      const at = pieceAt(s, c.targetKey!);
      if (at.y !== 1) return null; // bringUp deals with corners still stuck below
      // Line the corner up first, then read its white face IN THE ALIGNED
      // STATE — a top-layer turn carries the white sticker onto a different
      // face, so looking it up before the turn picks the wrong insert.
      const align = uTurnTowardCorner(at, parkPos);
      const aligned = align ? applyAlg(s, align) : s;
      const whiteFace = whiteFaceAt(aligned, parkPos);
      const tableSeq = CORNER_INSERTS[`${slotKeyOf(slot)}:whiteOn${whiteFace ?? ''}`];
      if (tableSeq) {
        const seq = [...(align ? [align] : []), ...tableSeq.split(' ')];
        return { seq, note: `Drop the white-${sideA}-${sideB} corner into its home.` };
      }
      // fallback: runtime search (should rarely trigger)
      const placedCorners = D_CORNER_POSITIONS.filter((p) => {
        const pc = readPiece(s, p);
        return pc.colors.includes('white') && pc.colors[0] === 'white';
      });
      const faces = facesAt(slot).filter((f) => f !== 'D');
      const moveSet = ['U', "U'", 'U2'];
      for (const f of faces) {
        moveSet.push(f, `${f}'`, `${f}2`);
      }
      const crossWasIntact = crossIntact(s);
      const res = bfs(
        s,
        (t) =>
          cornerPlaced(t, slot) &&
          (!crossWasIntact || crossIntact(t)) &&
          placedCorners.every((p) => {
            const pc = readPiece(t, p);
            return pc.colors.includes('white') && pc.colors[0] === 'white';
          }),
        { moveSet, maxDepth: 9, nodeCap: 500_000 },
      );
      if (!res || res.moves.length === 0) return null;
      return { seq: res.moves, note: `Drop the white-${sideA}-${sideB} corner into its home.` };
    },
  };

  bringUp.targetKey = cornerKey;
  place.targetKey = cornerKey;
  return [bringUp, place];
}

// ---------------------------------------------------------------------------
// Stage: the flip (x2)
// ---------------------------------------------------------------------------

function flipPhase(): PhaseDef {
  return {
    id: 'flip',
    stage: 'flip',
    title: 'Turn the cube over',
    instruction: () =>
      `Your flower is finished — but it is on the bottom where you cannot see it! Let's turn the whole cube over so the flower is on top. Watch: it does it for you.`,
    concept:
      'Turning the cube over does not change it one bit — it is the same cube, you are just holding it a new way. The flower is easier to work with where you can see it, and once the white pieces drop down into place from up here, the white side ends up safely underneath for the rest of the quest.',
    specific: () => `Turn the whole cube over, so the flower comes up to the top.`,
    // The flip phase only exists in the normal frame; it completes when the
    // app performs the rotation and switches to the flipped frame.
    done: () => false,
    nextMove: () => ({ rotation: 'x2' }),
  };
}

// ---------------------------------------------------------------------------
// Stage 3: middle layer edges
// ---------------------------------------------------------------------------




/** True when the whole white face (D layer) is intact: the cross edges are
 * side-aligned, and every D corner holds a white piece with white on D.
 * This is the invariant the middle and later stages must never break. */
function dLayerIntact(t: Uint8Array): boolean {
  for (const p of D_EDGE_POSITIONS) {
    if (!crossEdgePlaced(t, p)) return false;
  }
  return D_CORNER_POSITIONS.every((p) => {
    const pc = readPiece(t, p);
    return pc.colors.includes('white') && pc.colors[0] === 'white';
  });
}

/** True when the edge at this middle slot matches the two centers it touches,
 * INCLUDING orientation (a flipped edge is not solved). Frame-aware: centers
 * are read from the state. */
function middleSlotSolved(s: Uint8Array, slot: Vec3): boolean {
  const pc = readPiece(s, slot);
  const faces = facesAt(slot);
  return faces.every((f, i) => pc.colors[i] === centerColorOf(s, f));
}

/**
 * Search plans built from up to `rounds` applications of (setup turn, then one
 * of the known tricks), and return the SHORTEST one that actually reaches the
 * goal — verified by simulating it first.
 *
 * Two things fall out of this. A plan can never be wrong, because it is checked
 * before it is offered. And the coach stops taking the scenic route: among the
 * plans that work it always picks the fewest turns. One round is not always
 * enough — an edge that is aimed the wrong way round has to be tipped into the
 * wrong gap before it can be picked up the right way — which is exactly the
 * case a single-round search gives up on, then flails at.
 */
function shortestPlan(
  s: Uint8Array,
  setups: string[][],
  algs: string[][],
  goal: (t: Uint8Array) => boolean,
  rounds = 2,
): string[] | null {
  const box: { best: string[] | null } = { best: null };
  const walk = (state: Uint8Array, path: string[], depth: number) => {
    if (box.best && path.length >= box.best.length) return; // cannot beat the incumbent
    if (depth >= rounds) return;
    for (const setup of setups) {
      const afterSetup = setup.length ? applyAlg(state, setup.join(' ')) : state;
      for (const alg of algs) {
        const seq = [...path, ...setup, ...alg];
        if (box.best && seq.length >= box.best.length) continue;
        const t = applyAlg(afterSetup, alg.join(' '));
        if (goal(t)) {
          box.best = seq;
          continue;
        }
        walk(t, seq, depth + 1);
      }
    }
  };
  if (goal(s)) return null; // already there — the caller has nothing to do
  walk(s, [], 0);
  return box.best && box.best.length ? box.best : null;
}

const U_SETUPS: string[][] = [[], ['U'], ['U2'], ["U'"]];

function middlePhases(s: Uint8Array): PhaseDef[] {
  let idx = 0;
  for (const slotKey of Object.keys(MIDDLE_SLOTS)) {
    const info = MIDDLE_SLOTS[slotKey];
    if (middleSlotSolved(s, info.slot)) continue;
    // the edge that belongs here: colors = the two centers of this slot (frame-aware)
    const faces = facesAt(info.slot);
    const targetKey = [centerColorOf(s, faces[0]), centerColorOf(s, faces[1])].sort().join('|');
    const [c1, c2] = targetKey.split('|');
    const label = `${colorWord(c1)}-${colorWord(c2)}`;
    // Whatever is already right must survive — but only what is already right.
    // Demanding an intact bottom layer outright made the coach give up
    // entirely once a learner had turned a face at random and broken it, and
    // giving up is worse than a longer repair.
    const keepSolved = MIDDLE_POSITIONS.filter((p) => middleSlotSolved(s, p));
    const dWasIntact = dLayerIntact(s);
    const keepsProgress = (t: Uint8Array) =>
      (!dWasIntact || dLayerIntact(t)) && keepSolved.every((p) => middleSlotSolved(t, p));
    const allInserts = Object.values(MIDDLE_SLOTS).map((i) => i.seq.split(' '));

    // Finding the edge, lining it up and sliding it in are ONE phase. As three
    // separate phases they disagreed: "line up" wanted a top turn, the insert
    // began by moving the edge away again, and the coach bounced between them.
    const place: PhaseDef = {
      id: `middle-place-${idx}`,
      stage: 'middle',
      title: `Send the ${label} edge to the middle`,
      instruction: (s, c) => {
        const at = pieceAt(s, c.targetKey!);
        if (at.y === 0) {
          return `The ${label} edge is stuck in the wrong middle spot (${describePos(at)}). First we pop it up to the top.`;
        }
        return `Find the ${label} edge on the top — it is the one with no yellow. Now we slide it into the ${info.name} gap.`;
      },
      concept:
        'The middle pieces are the four edges with no yellow on them. Each one belongs in the gap between its two matching middles. The trick that puts one in works like a drawer: the piece beside the gap slides out of the way, the edge drops in, and the piece slides back. Nothing else moves.',
      specific: (s, c) => {
        const at = pieceAt(s, c.targetKey!);
        if (at.y === 0) return `It is in the middle band at ${describePos(at)} — the trick pops it up to the top so we can aim it properly.`;
        return `It is on the top at ${describePos(at)}. Spin the top to aim it, then the trick slides it in.`;
      },
      done: (s, c) => middleSlotSolved(s, c.targetPos!),
      nextMove: (s, c) => {
        if (middleSlotSolved(s, c.targetPos!)) return null;
        const at = pieceAt(s, c.targetKey!);

        if (at.y === 1) {
          // On top: pick the shortest spin+trick that genuinely fills this gap
          // without disturbing the bottom or a middle slot already finished.
          const plan = shortestPlan(s, U_SETUPS, allInserts, (t) =>
            middleSlotSolved(t, info.slot) && keepsProgress(t),
          );
          if (plan && plan.length) {
            return { seq: plan, note: `${ALG_NAMES.insert} — the ${label} piece slides into the ${info.name} gap.` };
          }
        }

        // Stuck in the middle band (wrong slot, or right slot but flipped):
        // pop it up to the top and let the next plan aim it properly.
        const kick = shortestPlan(
          s,
          U_SETUPS,
          allInserts,
          (t) => pieceAt(t, c.targetKey!).y === 1 && keepsProgress(t),
          1,
        );
        if (kick && kick.length) {
          return { seq: kick, note: `${ALG_NAMES.insert} pops the ${label} piece up to the top so we can aim it.` };
        }
        return null;
      },
    };

    place.targetKey = targetKey;
    place.targetPos = info.slot;
    // one slot at a time — see daisyPhases for why
    void idx;
    return [place];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Stage 4: yellow cross
// ---------------------------------------------------------------------------

function yellowUpCount(s: Uint8Array): number {
  return U_EDGE_POSITIONS.filter((p) => readPiece(s, p).colors[0] === 'yellow').length;
}


/** Simulate the yellow-cross steps: find (setup, alg) applications reaching the cross. */
function planYellowCross(s: Uint8Array): string[] | null {
  const algMoves = ALGS.yellowCross.split(' ');
  // deepen one application at a time so the FEWEST repeats wins; a plain
  // depth-limited search returns whichever branch it stumbles into first,
  // which is often two or three needless rounds longer
  const dfs = (state: Uint8Array, depth: number, path: string[], limit: number): string[] | null => {
    if (yellowUpCount(state) === 4) return path;
    if (depth >= limit) return null;
    for (const setup of ['', 'U', 'U2', "U'"]) {
      const after = setup ? applyAlg(state, setup) : state;
      const next = applyAlg(after, ALGS.yellowCross);
      const res = dfs(next, depth + 1, setup ? [...path, setup, ...algMoves] : [...path, ...algMoves], limit);
      if (res) return res;
    }
    return null;
  };
  for (let limit = 1; limit <= 4; limit++) {
    const res = dfs(s, 0, [], limit);
    if (res) return simplifyMoves(res);
  }
  return null;
}


/** Search for a sequence of (U-setup, algorithm) applications reaching `goal`. */
export function planLoop(s: Uint8Array, alg: string, goal: (t: Uint8Array) => boolean, maxSteps: number): string[] | null {
  const algMoves = alg.split(' ');
  const dfs = (state: Uint8Array, depth: number, path: string[], limit: number): string[] | null => {
    if (goal(state)) return path;
    if (depth >= limit) return null;
    for (const setup of ['', 'U', 'U2', "U'"]) {
      const after = setup ? applyAlg(state, setup) : state;
      const next = applyAlg(after, alg);
      const res = dfs(next, depth + 1, setup ? [...path, setup, ...algMoves] : [...path, ...algMoves], limit);
      if (res) return res;
    }
    return null;
  };
  // deepen one repeat at a time so the shortest plan wins (see planYellowCross)
  for (let limit = 0; limit <= maxSteps; limit++) {
    const res = dfs(s, 0, [], limit);
    if (res) return simplifyMoves(res);
  }
  return null;
}

function yellowCrossPhase(): PhaseDef {
  return {
    id: 'yellow-cross',
    stage: 'yellowCross',
    title: 'Draw a yellow plus sign',
    instruction: () =>
      `Time for ${ALG_NAMES.yellowCross}. Do it once, look at the top, and do it again if you need to — until there is a yellow plus sign up there.`,
    concept:
      'Watch the yellow shapes on top change each time: first a single dot, then a little corner shape like the letter L, then a straight line, and then the plus sign. Every go flips two yellow squares face-up, so the shape grows the same way every time. Nothing underneath moves at all.',
    specific: (s) => {
      const n = yellowUpCount(s);
      if (n === 0) return `Just a yellow dot up there so far. One go of ${ALG_NAMES.yellowCross} turns it into an L shape.`;
      if (n === 2) return `You have the L shape. Point its two arms at the back and the left, then do ${ALG_NAMES.yellowCross} again.`;
      return `You have a straight line. Lay it flat from left to right, then do ${ALG_NAMES.yellowCross} once more.`;
    },
    done: (s) => yellowUpCount(s) === 4,
    nextMove: (s) => {
      if (yellowUpCount(s) === 4) return null;
      const plan = planYellowCross(s);
      if (!plan) return null;
      return { seq: plan, note: `${ALG_NAMES.yellowCross} — keep going until the plus sign appears.` };
    },
  };
}

// ---------------------------------------------------------------------------
// Stage 5: position yellow edges (Sune)
// ---------------------------------------------------------------------------

function yellowEdgesPhase(): PhaseDef {
  const correctCount = (s: Uint8Array) =>
    U_EDGE_POSITIONS.filter((p) => {
      const pc = readPiece(s, p);
      if (!pc.colors.includes('yellow')) return false;
      const side = pc.colors[0] === 'yellow' ? pc.colors[1] : pc.colors[0];
      const sideFace = facesAt(p)[1];
      return side === centerColorOf(s, sideFace);
    }).length;
  const edgeMatches = (s: Uint8Array, p: Vec3): boolean => {
    const pc = readPiece(s, p);
    if (!pc.colors.includes('yellow')) return false;
    const side = pc.colors[0] === 'yellow' ? pc.colors[1] : pc.colors[0];
    return side === centerColorOf(s, facesAt(p)[1]);
  };
  return {
    id: 'yellow-edges',
    stage: 'yellowEdges',
    title: 'Match the side colours',
    instruction: () =>
      `Now make each side piece match the colour underneath it. ${ALG_NAMES.sune} spins three of them around like a merry-go-round until they all line up.`,
    concept:
      'The plus sign is done, but the side colours do not match their middles yet. This trick takes three of the top pieces and moves them round in a circle, leaving the front one exactly where it is. So park a piece that is already correct at the front, and spin the other three until they land.',
    specific: (s) => {
      const n = correctCount(s);
      if (n === 0) return `None of them match yet. One go of ${ALG_NAMES.sune} will get at least one lined up.`;
      const at = U_EDGE_POSITIONS.find((p) => edgeMatches(s, p))!;
      const name = at.x === 0 && at.z === 1 ? 'front' : at.x === 1 ? 'right' : at.x === 0 ? 'back' : 'left';
      return `${n} of the 4 match. The ${name} one is already right — spin the top to bring it to the front, then do ${ALG_NAMES.sune}.`;
    },
    done: (s) => correctCount(s) === 4,
    nextMove: (s) => {
      if (correctCount(s) === 4) return null;
      const plan = planLoop(s, ALGS.sune, (t) => correctCount(t) === 4, 4);
      if (!plan) return null;
      return { seq: plan, note: `${ALG_NAMES.sune} — three pieces go round; keep going until all four match.` };
    },
  };
}

// ---------------------------------------------------------------------------
// Stage 6: position yellow corners (the Corner Swapper)
// ---------------------------------------------------------------------------

function yellowCornersPosPhase(): PhaseDef {
  const correctCount = (s: Uint8Array) => U_CORNER_POSITIONS.filter((p) => cornerInPlace(s, p)).length;
  return {
    id: 'yellow-corners-pos',
    stage: 'yellowCornersPos',
    title: 'Send the corners to their spots',
    instruction: () =>
      `Get each corner to the right spot. Do not worry if a corner is facing the wrong way round — we fix that at the very end. ${ALG_NAMES.niklas} moves three corners around in a circle.`,
    concept:
      'A corner is in the right spot when its three colours match the three middles around it, even if it is facing the wrong way. This trick swaps three corners round and leaves the front-right one alone — so hold a corner that is already right at the front-right, and circle the others until they land.',
    specific: (s) => {
      const n = correctCount(s);
      if (n === 0) return `No corner is in its spot yet. One go of ${ALG_NAMES.niklas} will put one right.`;
      const at = U_CORNER_POSITIONS.find((p) => cornerInPlace(s, p))!;
      const name = at.x === 1 && at.z === 1 ? 'front-right' : at.x === -1 && at.z === 1 ? 'front-left' : at.x === 1 ? 'back-right' : 'back-left';
      return `${n} corner${n === 1 ? ' is' : 's are'} home. Keep the ${name} one at the front-right and do ${ALG_NAMES.niklas}.`;
    },
    done: (s) => correctCount(s) === 4 && yellowEdgesSolved(s),
    nextMove: (s) => {
      if (correctCount(s) === 4 && yellowEdgesSolved(s)) return null;
      // The U-setups in the search rotate the top edges, so the goal must
      // keep the yellow edges aligned too — otherwise a plan could "solve"
      // the corners while leaving the edges rotated (which nothing later fixes).
      const plan = planLoop(s, ALGS.niklas, (t) => correctCount(t) === 4 && yellowEdgesSolved(t), 4);
      if (!plan) return null;
      return { seq: plan, note: `${ALG_NAMES.niklas} — three corners go round; keep going until each one is home.` };
    },
  };
}

// ---------------------------------------------------------------------------
// Stage 7: turn the last corners the right way up (the Twister)
// ---------------------------------------------------------------------------

function yellowCornersOrientPhase(): PhaseDef {
  return {
    id: 'yellow-corners-orient',
    stage: 'yellowCornersOrient',
    title: 'Turn the last corners the right way up',
    instruction: () =>
      `Last bit! Keep a wonky corner at the top front-right and do ${ALG_NAMES.twist} over and over until its yellow looks up at you. Then spin ONLY the top to bring the next wonky corner there, and do it again.`,
    concept:
      'This is the magic trick. The cube is going to look completely broken in the middle of it — that is meant to happen, and it is the part grown-ups panic about. As long as you only ever spin the TOP between corners, everything underneath puts itself back together the moment the last corner turns up the right way. Trust it and keep going.',
    specific: (s) => {
      const urf = readPiece(s, pos(1, 1, 1));
      if (urf.colors[0] === 'yellow') return `That corner is looking up now. Spin just the top to bring the next wonky one to the front-right.`;
      const wf = urf.colors.indexOf('yellow') === 1 ? 'front' : 'right';
      return `The front-right corner has its yellow on the ${wf}. Do ${ALG_NAMES.twist} again. It will look messy — that is supposed to happen.`;
    },
    done: cubeSolved,
    nextMove: (s) => {
      if (cubeSolved(s)) return null;
      // Search {Twister, U} for the shortest finishing plan. The obvious greedy
      // "twist until yellow is up, then turn the top" is NOT guaranteed to
      // terminate (the Twister also swaps the two back corners), but the search
      // space from a valid state here is tiny and always contains the answer.
      const twistMoves = ALGS.twist.split(' ');
      const seen = new Set<string>();
      const queue: { s: Uint8Array; p: string[]; steps: number }[] = [{ s, p: [], steps: 0 }];
      seen.add(stateHash(s));
      let head = 0;
      let nodeCap = 0;
      while (head < queue.length && nodeCap < 400_000) {
        nodeCap++;
        const { s: cur, p, steps } = queue[head++];
        if (steps >= 30) continue;
        for (const [mv, name] of [[ALGS.twist, twistMoves], ['U', ['U']]] as const) {
          const ns = applyAlg(cur, mv);
          const h = stateHash(ns);
          if (seen.has(h)) continue;
          seen.add(h);
          const np = [...p, ...name];
          if (cubeSolved(ns)) {
            return { seq: np, note: `${ALG_NAMES.twist} — the front-right corner turns a little each time. The mess underneath fixes itself at the end.` };
          }
          queue.push({ s: ns, p: np, steps: steps + 1 });
        }
      }
      return null;
    },
  };
}

// ---------------------------------------------------------------------------
// Public API (frame-aware)
// ---------------------------------------------------------------------------

export interface CoachStep {
  stage: StageId;
  phase: PhaseDef;
  ctx: PhaseContext;
  /** suggested next moves (null when the phase has no move, e.g. the flip) */
  next: { seq: string[]; note: string } | { rotation: 'x2' } | null;
}

/**
 * Analyze a view-frame state: which stage/phase we are in and what to do next.
 * `view` must be the state in the current frame (see frame.ts).
 */
/**
 * Work out what the learner should do next.
 *
 * `preferPhaseId` is the phase the coach was last working on. Plans are
 * multi-move and their goals only hold once the WHOLE plan has run, so
 * re-analyzing after a single move can land mid-plan, where an earlier phase
 * looks unfinished and asks for the move just made to be undone. Sticking to
 * the phase already in progress until it is genuinely done is what keeps the
 * coach from arguing with itself.
 */
export function analyze(
  view: Uint8Array,
  flipped: boolean,
  completed: Set<StageId> = new Set(),
  preferPhaseId?: string,
): CoachStep | null {
  const step = tidy(analyzeWith(view, flipped, completed, preferPhaseId));
  if (step && step.next) return step;

  // Dead end. Usually that means the learner has broken something the coach
  // had already ticked off and is therefore skipping. Drop the ticks that are
  // no longer true and try again.
  //
  // This only runs on a dead end, deliberately. Ticks cannot be re-checked
  // eagerly, because the last stage takes the bottom layers apart on purpose
  // partway through — re-checking there would send the coach off to "repair"
  // the bottom and undo the last layer, over and over.
  const stillGood = new Set<StageId>(
    [...completed].filter((id) => STAGE_SOLVED[id](view)),
  );
  if (stillGood.size === completed.size) return step;
  const retry = tidy(analyzeWith(view, flipped, stillGood, preferPhaseId));
  if (!retry || !retry.next) return step;
  completed.clear();
  for (const id of stillGood) completed.add(id);
  return retry;
}

/** Cancel redundant turns in whatever plan a phase produced. Doing it here,
 * on the single way out, means every phase benefits and none has to remember. */
function tidy(step: CoachStep | null): CoachStep | null {
  if (!step || !step.next || !('seq' in step.next)) return step;
  const seq = simplifyMoves(step.next.seq);
  if (seq.length === 0) return { ...step, next: null };
  if (seq.length === step.next.seq.length) return step;
  return { ...step, next: { ...step.next, seq } };
}

function analyzeWith(
  view: Uint8Array,
  flipped: boolean,
  completed: Set<StageId>,
  preferPhaseId?: string,
): CoachStep | null {
  let stage: StageId | null;
  if (!flipped) {
    if (!STAGE_SOLVED.daisy(view)) stage = 'daisy';
    else stage = 'flip';
  } else {
    stage = null;
    for (const id of STAGE_ORDER) {
      if (id === 'daisy' || id === 'flip' || completed.has(id)) continue;
      if (!STAGE_SOLVED[id](view)) {
        stage = id;
        break;
      }
    }
  }
  if (!stage) {
    return null;
  }
  const phases = phasesForStage(stage, view);
  const ctxOf = (phase: PhaseDef): PhaseContext => ({
    targetKey: phase.targetKey,
    targetPos: phase.targetPos,
  });

  // stay on the phase already in progress, as long as it is unfinished and can
  // still offer a move (a dead end falls through to the normal scan)
  if (preferPhaseId) {
    const preferred = phases.find((p) => p.id === preferPhaseId);
    if (preferred) {
      const ctx = ctxOf(preferred);
      if (!preferred.done(view, ctx)) {
        const next = preferred.nextMove(view, ctx);
        if (next) return { stage, phase: preferred, ctx, next };
      }
    }
  }

  for (const phase of phases) {
    const ctx = ctxOf(phase);
    if (!phase.done(view, ctx)) {
      return { stage, phase, ctx, next: phase.nextMove(view, ctx) };
    }
  }
  return null;
}

/**
 * Full solving plan from the current view state (the demo mode).
 * Returns moves expressed in the view frame; a 'x2' entry means "flip the cube".
 */
export function solvePlan(view: Uint8Array, flipped: boolean): { move: string; note: string; stage: StageId }[] {
  const plan: { move: string; note: string; stage: StageId }[] = [];
  let s = view;
  let f = flipped;
  const completed = new Set<StageId>();
  let guard = 0;
  while (guard < 400) {
    guard++;
    const step = analyze(s, f, completed);
    if (!step) break;
    // stages that are solved (and not yet recorded) are finished for good.
    // Only mark stages STRICTLY BEFORE the current one: a stage's predicate
    // may hold transiently while a later stage is still working (e.g. corner
    // positions can be coincidentally correct mid-middle-stage), and marking
    // it early would let its successors skip it forever. Once we have moved
    // past a stage, its algorithms are verified to preserve it.
    const curIdx = STAGE_ORDER.indexOf(step.stage);
    for (const id of STAGE_ORDER) {
      if (!completed.has(id) && id !== 'daisy' && id !== 'flip' && STAGE_ORDER.indexOf(id) < curIdx && STAGE_SOLVED[id](s)) {
        completed.add(id);
      }
    }
    if (step.next && 'rotation' in step.next) {
      f = !f;
      s = applyRotation(s, 'x2');
      plan.push({ move: 'x2', note: 'Flip the cube over (x2) — white goes to the bottom.', stage: step.stage });
    } else if (step.next) {
      for (const m of step.next.seq) {
        s = applyAlg(s, m);
        plan.push({ move: m, note: step.next.note, stage: step.stage });
      }
    } else {
      break; // phase has no move and isn't done — shouldn't happen; avoid infinite loop
    }
  }
  return plan;
}
