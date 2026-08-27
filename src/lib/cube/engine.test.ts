import { describe, expect, it } from 'vitest';
import {
  ALL_MOVES,
  applyAlg,
  applyMove,
  CORNER_POSITIONS,
  EDGE_POSITIONS,
  HOME_BY_KEY,
  inverseAlg,
  isSolved,
  parseAlg,
  pieceSolved,
  readPiece,
  randomScramble,
  solvedState,
  stateHash,
} from './engine';

// The `cubejs` library is an independent implementation; we use it as an
// oracle to cross-check our move conventions.
// @ts-ignore - cubejs is CJS without types
import Cube from 'cubejs';

function faceletString(state: Uint8Array): string {
  const letters = 'UDFBRL'; // color index -> face letter (our face order)
  let s = '';
  for (let i = 0; i < 54; i++) s += letters[state[i]];
  return s;
}

/** Convert our state to cubejs's facelet string convention.
 * cubejs orders faces U R F D L B (we order U D F B R L) and mirrors F and B
 * columns; move directions are WCA-standard in both. */
function toCubejsOrder(state: Uint8Array): string {
  const cubejsOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
  const mine = ['U', 'D', 'F', 'B', 'R', 'L'];
  const letters = 'UDFBRL';
  let s = '';
  for (const f of cubejsOrder) {
    const i = mine.indexOf(f);
    for (let k = 0; k < 9; k++) {
      const row = Math.floor(k / 3);
      const col = k % 3;
      const mirrorCol = f === 'F' || f === 'B' ? 2 - col : col;
      s += letters[state[i * 9 + row * 3 + mirrorCol]];
    }
  }
  return s;
}

/** Apply a move to a cubejs cube (WCA-standard directions in both). */
function cubejsMove(ref: Cube, move: string): void {
  ref.move(move);
}

function fromFaceletString(str: string): Uint8Array {
  const letters = 'UDFBRL';
  const s = new Uint8Array(54);
  for (let i = 0; i < 54; i++) s[i] = letters.indexOf(str[i]);
  return s;
}

describe('move conventions vs cubejs oracle', () => {
  it('matches cubejs for every single move', () => {
    const mine = solvedState();
    const ref = new Cube();
    for (const move of ALL_MOVES) {
      mine.set(applyMove(mine, move));
      cubejsMove(ref, move);
      expect(toCubejsOrder(mine)).toBe(ref.asString());
    }
  });

  it('matches cubejs for long random sequences', () => {
    for (let trial = 0; trial < 30; trial++) {
      const seq = randomScramble();
      const mine = applyAlg(solvedState(), seq.join(' '));
      const ref = new Cube();
      for (const m of seq) cubejsMove(ref, m);
      expect(toCubejsOrder(mine)).toBe(ref.asString());
    }
  });

  it('inverse + forward = identity', () => {
    const seq = randomScramble().join(' ');
    const s = applyAlg(solvedState(), seq);
    const back = applyAlg(s, inverseAlg(seq));
    expect(back).toEqual(solvedState());
  });

  it('stateHash distinguishes states', () => {
    expect(stateHash(solvedState())).not.toBe(stateHash(applyMove(solvedState(), 'R')));
  });
});

describe('piece helpers', () => {
  it('readPiece on solved cube gives home colors', () => {
    const s = solvedState();
    for (const pos of EDGE_POSITIONS) {
      const p = readPiece(s, pos);
      expect(p.kind).toBe('edge');
      expect(p.colors).toHaveLength(2);
      expect(pieceSolved(s, pos)).toBe(true);
    }
    for (const pos of CORNER_POSITIONS) {
      const p = readPiece(s, pos);
      expect(p.kind).toBe('corner');
      expect(p.colors).toHaveLength(3);
      expect(pieceSolved(s, pos)).toBe(true);
    }
  });

  it('every piece key maps to a home position and back', () => {
    const s = solvedState();
    for (const pos of [...EDGE_POSITIONS, ...CORNER_POSITIONS]) {
      const p = readPiece(s, pos);
      const home = HOME_BY_KEY[p.faceKeys];
      expect(home).toBeDefined();
      expect(home.x).toBe(pos.x);
      expect(home.y).toBe(pos.y);
      expect(home.z).toBe(pos.z);
    }
  });

  it('piece identity survives moves (piece tracking)', () => {
    const s = applyAlg(solvedState(), "R U R' U' F R2 D' L");
    // every piece must still exist somewhere with the same color set
    const seen = new Set<string>();
    for (const pos of [...EDGE_POSITIONS, ...CORNER_POSITIONS]) {
      const p = readPiece(s, pos);
      seen.add(`${p.kind}:${p.faceKeys}`);
    }
    expect(seen.size).toBe(20);
  });

  it('parseAlg rejects garbage', () => {
    expect(() => parseAlg('R X U')).toThrow();
  });

  it('randomScramble is valid and unsolves the cube', () => {
    const seq = randomScramble();
    expect(seq.length).toBeGreaterThanOrEqual(20);
    expect(isSolved(applyAlg(solvedState(), seq.join(' ')))).toBe(false);
  });
});

describe('round trips', () => {
  it('applyAlg from facelet string equals direct application', () => {
    const s = applyAlg(solvedState(), "R U R' U'");
    const t = fromFaceletString(faceletString(s));
    expect(t).toEqual(s);
  });
});
