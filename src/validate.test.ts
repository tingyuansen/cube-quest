import { it, expect } from 'vitest';
import { applyAlg, solvedState, randomScramble } from './lib/cube/engine';
import { edgeFlipParity, cornerTwistParity, permutationParity, validateCube } from './validate';

const MOVES = ['U', "U'", 'D', "D'", 'R', "R'", 'L', "L'", 'F', "F'", 'B', "B'", 'U2', 'D2', 'R2', 'L2', 'F2', 'B2'];

it('accepts the solved cube and every random scramble', () => {
  expect(validateCube(solvedState()).ok).toBe(true);
  for (let trial = 0; trial < 3000; trial++) {
    const s = applyAlg(solvedState(), randomScramble().join(' '));
    const r = validateCube(s);
    expect(r.ok, `scramble ${trial} rejected: ${r.error}`).toBe(true);
  }
});

it('all three parities are 0 on every reachable state (BFS to depth 4)', () => {
  let queue: Uint8Array[] = [solvedState()];
  const seen = new Set<string>([solvedState().join('')]);
  for (let depth = 0; depth < 4; depth++) {
    const next: Uint8Array[] = [];
    for (const s of queue) {
      expect(edgeFlipParity(s), `edge parity at depth ${depth}`).toBe(0);
      expect(cornerTwistParity(s), `corner parity at depth ${depth}`).toBe(0);
      expect(permutationParity(s), `permutation parity at depth ${depth}`).toBe(0);
      for (const m of MOVES) {
        const t = applyAlg(s, m);
        const key = t.join('');
        if (!seen.has(key)) {
          seen.add(key);
          next.push(t);
        }
      }
    }
    queue = next;
  }
});

it('rejects a single flipped middle edge (FR stickers swapped)', () => {
  const s = solvedState();
  const bad = new Uint8Array(s);
  [bad[21], bad[39]] = [bad[39], bad[21]]; // FR edge facelets
  expect(edgeFlipParity(bad)).toBe(1);
  const r = validateCube(bad);
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/flipped/i);
});

it('rejects a twisted corner (URF stickers rotated)', () => {
  const s = solvedState();
  const bad = new Uint8Array(s);
  [bad[8], bad[36]] = [bad[36], bad[8]]; // URF corner: U and R facelets
  expect(cornerTwistParity(bad)).not.toBe(0);
  const r = validateCube(bad);
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/twisted/i);
});

it('rejects a 2-edge swap (odd permutation)', () => {
  const s = solvedState();
  const bad = new Uint8Array(s);
  // swap the FR piece with the FL piece (fids FR=[21,39], FL=[23,50])
  const fr = [bad[21], bad[39]];
  bad[21] = bad[23]; bad[39] = bad[50];
  bad[23] = fr[0]; bad[50] = fr[1];
  expect(edgeFlipParity(bad)).toBe(0);
  expect(cornerTwistParity(bad)).toBe(0);
  expect(permutationParity(bad)).toBe(1);
  const r = validateCube(bad);
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/swapped/i);
});

it('rejects a 2-corner swap (odd permutation)', () => {
  const s = solvedState();
  const bad = new Uint8Array(s);
  // swap the URF piece with the UFL piece (URF=[8,18,36], UFL=[6,20,47])
  const urf = [bad[8], bad[18], bad[36]];
  bad[8] = bad[6]; bad[18] = bad[20]; bad[36] = bad[47];
  bad[6] = urf[0]; bad[20] = urf[1]; bad[47] = urf[2];
  expect(cornerTwistParity(bad)).toBe(0);
  expect(permutationParity(bad)).toBe(1);
  expect(validateCube(bad).ok).toBe(false);
});

it('rejects wrong color counts and duplicate pieces', () => {
  const s = solvedState();
  const dup = new Uint8Array(s);
  // duplicate the UF edge piece: write its colors onto the UR position
  // UF edge facelets: U(1,1)=4, F(1,0)=21 ; UR: U(1,2)=5, R(1,0)=39
  dup[5] = dup[4];
  dup[39] = dup[21];
  const r = validateCube(dup);
  expect(r.ok).toBe(false);

  const counts = new Uint8Array(s);
  counts[0] = 1; // white now appears 10 times, green 8
  const r2 = validateCube(counts);
  expect(r2.ok).toBe(false);
  expect(r2.error).toMatch(/9/);
});
