import { describe, expect, it } from 'vitest';
import { simplifyMoves, applyAlg, solvedState, stateHash, randomScramble } from './engine';

const parse = (s: string) => (s ? s.split(' ') : []);

describe('simplifyMoves', () => {
  it('cancels a turn against its own undo', () => {
    expect(simplifyMoves(parse("U U'"))).toEqual([]);
    expect(simplifyMoves(parse("R' R"))).toEqual([]);
  });

  it('adds up turns of the same face', () => {
    expect(simplifyMoves(parse('U U'))).toEqual(['U2']);
    expect(simplifyMoves(parse('U2 U'))).toEqual(["U'"]);
    expect(simplifyMoves(parse('U U2'))).toEqual(["U'"]);
    expect(simplifyMoves(parse('U2 U2'))).toEqual([]);
    expect(simplifyMoves(parse("U' U'"))).toEqual(['U2']);
  });

  it('repeats until nothing is left to cancel', () => {
    // R U U' R' collapses entirely once the inner pair goes
    expect(simplifyMoves(parse("R U U' R'"))).toEqual([]);
    expect(simplifyMoves(parse("F R U U' R' F'"))).toEqual([]);
  });

  it('leaves genuinely different faces alone', () => {
    expect(simplifyMoves(parse("R U R' U'"))).toEqual(["R", "U", "R'", "U'"]);
  });

  it('handles whole-cube rotations the same way', () => {
    expect(simplifyMoves(parse('y2 y2'))).toEqual([]);
    expect(simplifyMoves(parse("y y'"))).toEqual([]);
  });

  it('never changes what a sequence does to the cube', () => {
    const cases = [
      "U U' R",
      "U2 U R U' R' U' F' U F",
      "R U R' U R U2 R' R U R' U R U2 R'",
      "U' L' U L U F U' F' U U' L' U L U F U' F'",
      "F R U R' U' F' F R U R' U' F'",
    ];
    for (const alg of cases) {
      const raw = applyAlg(solvedState(), alg);
      const simple = applyAlg(solvedState(), simplifyMoves(parse(alg)).join(' '));
      expect(stateHash(simple)).toBe(stateHash(raw));
    }
  });

  it('never changes the cube for random sequences either', () => {
    for (let i = 0; i < 200; i++) {
      const alg = randomScramble().join(' ');
      const raw = applyAlg(solvedState(), alg);
      const simplified = simplifyMoves(parse(alg));
      const simple = applyAlg(solvedState(), simplified.join(' '));
      expect(stateHash(simple)).toBe(stateHash(raw));
      expect(simplified.length).toBeLessThanOrEqual(alg.split(' ').length);
    }
  });

  it('leaves no two neighbouring turns of the same face', () => {
    for (let i = 0; i < 200; i++) {
      const out = simplifyMoves(randomScramble());
      for (let j = 1; j < out.length; j++) expect(out[j][0]).not.toBe(out[j - 1][0]);
    }
  });
});
