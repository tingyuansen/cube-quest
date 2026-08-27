import { describe, expect, it } from 'vitest';
import {
  applyAlg,
  randomScramble,
  solvedState,
} from './engine';
import {
  ALGS, MIDDLE_SLOTS, analyze, STAGE_SOLVED, STAGE_ORDER, cubeSolved,
  crossSolved, cornersSolved, middleSolved, yellowEdgesSolved,
} from './phases';
import type { StageId } from './phases';
import { applyUserMove, frameState, rotateFrame, IDENTITY_FRAME } from './frame';
import { readPiece } from './engine';

const pos = (x: number, y: number, z: number) => ({ x, y, z });

describe('algorithm facts (regression, frame-aware)', () => {
  // The post-flip view of a solved cube (white on D, yellow on U) is what the
  // algorithms operate on; all checks below read centers from the state, so
  // they are valid in that frame.
  const base = () => applyAlg(solvedState(), 'x2');

  it('yellowCross preserves the first two layers', () => {
    const after = applyAlg(base(), ALGS.yellowCross);
    expect(crossSolved(after)).toBe(true);
    expect(cornersSolved(after)).toBe(true);
    expect(middleSolved(after)).toBe(true);
  });

  it('sune cycles three U edges and fixes UF', () => {
    const before = base();
    const after = applyAlg(before, ALGS.sune);
    // the edge at UF (view) is fixed; UR/UB/UL permuted but stay yellow-up
    const uf = readPiece(after, pos(0, 1, 1));
    expect(uf.colors[0] === 'yellow' && uf.faceKeys === readPiece(before, pos(0, 1, 1)).faceKeys).toBe(true);
    for (const p of [pos(1, 1, 0), pos(0, 1, -1), pos(-1, 1, 0)]) {
      const pc = readPiece(after, p);
      expect(pc.colors.some((c) => c === 'yellow')).toBe(true);
    }
    // F2L preserved
    expect(crossSolved(after)).toBe(true);
    expect(cornersSolved(after)).toBe(true);
    expect(middleSolved(after)).toBe(true);
  });

  it('niklas cycles three U corners and fixes URF, preserving everything else', () => {
    const before = base();
    const after = applyAlg(before, ALGS.niklas);
    expect(readPiece(after, pos(1, 1, 1)).faceKeys).toBe(readPiece(before, pos(1, 1, 1)).faceKeys);
    // everything below the U layer preserved
    expect(crossSolved(after)).toBe(true);
    expect(cornersSolved(after)).toBe(true);
    expect(middleSolved(after)).toBe(true);
    expect(yellowEdgesSolved(after)).toBe(true);
  });

  it('middle inserts: park at UF/UB and insert, preserving everything else', () => {
    for (const key of ['FR', 'FL', 'BR', 'BL'] as const) {
      const info = MIDDLE_SLOTS[key];
      const s = base();
      const inverseSeq = info.seq
        .split(' ')
        .slice()
        .reverse()
        .map((m) => (m.length === 1 ? `${m}'` : m.length === 2 && m[1] === '2' ? m : m[0]))
        .join(' ');
      const kicked = applyAlg(s, inverseSeq);
      // the slot's edge must be in the U layer now
      const slotPiece = readPiece(base(), info.slot).faceKeys;
      let inU = false;
      for (const p of [pos(0, 1, 1), pos(1, 1, 0), pos(0, 1, -1), pos(-1, 1, 0)]) {
        if (readPiece(kicked, p).faceKeys === slotPiece) inU = true;
      }
      expect(inU).toBe(true);
      const fixed = applyAlg(kicked, info.seq);
      expect(cubeSolved(fixed)).toBe(true);
    }
  });
});

describe('whole-coach fuzz: solve random scrambles', () => {
  it('solves 40 random scrambles within a move budget', async () => {
    const failures: string[] = [];
    for (let trial = 0; trial < 40; trial++) {
      // hand the event loop back between scrambles: this loop is heavy enough
      // that holding it for the whole run starves vitest's own heartbeat on a
      // slow CI runner, which fails the run even though every test passed
      await new Promise((resolve) => setTimeout(resolve, 0));
      const scramble = randomScramble().join(' ');
      const state = applyAlg(solvedState(), scramble);
      // Drive the coach one step at a time (as the app does): analyze, then
      // apply the suggested sequence atomically, then re-analyze.
      let physical = state;
      let frame = IDENTITY_FRAME;
      let flipped = false;
      const completed = new Set<StageId>();
      const stagesSeen = new Set<string>();
      let bad = false;
      let moves = 0;
      let guard = 0;
      while (guard < 500 && moves < 400 && !bad) {
        guard++;
        const view = frameState(physical, frame);
        if (cubeSolved(view)) break;
        const step = analyze(view, flipped, completed);
        if (!step) {
          failures.push(`trial ${trial}: analyze returned null at ${moves} moves`);
          bad = true;
          break;
        }
        stagesSeen.add(step.stage);
        // stages strictly before the current one must be solved (sequence
        // boundaries only — the app applies each suggestion atomically)
        const curIdx = STAGE_ORDER.indexOf(step.stage as StageId);
        for (let i = 0; i < curIdx; i++) {
          const id = STAGE_ORDER[i];
          if (id === 'flip' || id === 'daisy') continue;
          if (!STAGE_SOLVED[id](view)) {
            failures.push(`trial ${trial}: stage ${id} not solved while in ${step.stage} at ${moves} moves`);
            bad = true;
            break;
          }
        }
        // mark stages strictly before the current one as finished for good
        for (const id of STAGE_ORDER) {
          if (!completed.has(id) && id !== 'daisy' && id !== 'flip' && STAGE_ORDER.indexOf(id) < curIdx && STAGE_SOLVED[id](view)) {
            completed.add(id);
          }
        }
        const mv = step.next;
        if (!mv) {
          failures.push(`trial ${trial}: no move suggested at ${moves} moves`);
          bad = true;
          break;
        }
        if ('rotation' in mv) {
          frame = rotateFrame(frame, mv.rotation);
          flipped = !flipped;
        } else {
          for (const m of mv.seq) {
            if (m === 'x2' || m === 'y2' || m === 'y' || m === "y'") {
              frame = rotateFrame(frame, m);
              if (m === 'x2') flipped = !flipped;
            } else {
              physical = applyUserMove(physical, frame, m);
              moves++;
            }
          }
        }
      }
      if (!bad && !cubeSolved(frameState(physical, frame))) {
        failures.push(`trial ${trial}: not solved after ${moves} moves`);
        continue;
      }
      if (bad) continue;
      expect(stagesSeen.size).toBeGreaterThanOrEqual(6);
    }
    expect(failures).toEqual([]);
  }, 60_000);

  it('analyze() returns a coherent step for any state', () => {
    for (let trial = 0; trial < 20; trial++) {
      const scramble = randomScramble().join(' ');
      const state = applyAlg(solvedState(), scramble);
      for (const flipped of [false, true]) {
        const view = applyAlg(state, flipped ? 'x2' : '');
        const step = analyze(view, flipped);
        if (cubeSolved(view)) {
          expect(step).toBeNull();
        } else {
          expect(step).not.toBeNull();
          expect(step!.next).not.toBeNull();
        }
      }
    }
  });
});
