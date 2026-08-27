// ---------------------------------------------------------------------------
// The learner must never be left without an instruction.
//
// "Show me" puts the next thing to do on the cube itself. It used to handle
// only face turns, so it quietly vanished on the one step that is a whole-cube
// rotation — the flip — which is the most confusing possible place to lose your
// instructions, because the view changes at the same moment.
// ---------------------------------------------------------------------------
import { describe, expect, it } from 'vitest';
import { applyAlg, randomScramble, solvedState } from './lib/cube/engine';
import { analyze, cubeSolved, STAGE_SOLVED, STAGE_ORDER } from './lib/cube/phases';
import type { StageId } from './lib/cube/phases';
import { applyUserMove, frameState, rotateFrame, IDENTITY_FRAME } from './lib/cube/frame';
import { nextTurnOf } from './nextTurn';
import { toQuarterTurns } from './store';

const ROTATIONS = new Set(['x2', 'y2', 'y', "y'"]);

/** Play a scramble the way the app does, reporting any point at which the coach
 * had something to suggest but the badge would have shown nothing. */
function blindSpots(scramble: string): string[] {
  let physical = applyAlg(solvedState(), scramble);
  let frame = IDENTITY_FRAME;
  let flipped = false;
  const completed = new Set<StageId>();
  let plan: string[] | null = null;
  let planIndex = 0;
  let phaseId: string | undefined;
  const missing: string[] = [];

  for (let guard = 0; guard < 700; guard++) {
    const view = frameState(physical, frame);
    if (cubeSolved(view)) break;

    let move: string | null = null;
    if (plan && planIndex < plan.length) {
      move = plan[planIndex++];
    } else {
      plan = null;
      planIndex = 0;
      const step = analyze(view, flipped, completed, phaseId);
      if (!step || !step.next) break;
      phaseId = step.phase.id;
      const curIdx = STAGE_ORDER.indexOf(step.stage);
      for (const id of STAGE_ORDER) {
        if (id === 'daisy' || id === 'flip') continue;
        if (STAGE_ORDER.indexOf(id) < curIdx && STAGE_SOLVED[id](view)) completed.add(id);
      }
      if ('rotation' in step.next) {
        move = step.next.rotation;
      } else {
        plan = toQuarterTurns(step.next.seq);
        planIndex = 1;
        move = plan[0];
      }
      // the badge is read at exactly this moment: a fresh suggestion, nothing pending
      const shown = nextTurnOf({
        step,
        pendingSeq: plan,
        pendingIndex: 0,
        solved: false,
        earnedSolve: false,
      });
      if (!shown) missing.push(`${step.stage}/${step.phase.id} -> ${move}`);
    }
    if (!move) break;

    if (ROTATIONS.has(move)) {
      frame = rotateFrame(frame, move);
      if (move === 'x2') flipped = !flipped;
    } else {
      physical = applyUserMove(physical, frame, move);
    }
  }
  return missing;
}

describe('the next-turn badge is never blank while there is something to do', () => {
  it('shows an instruction at every step of a full solve', () => {
    const missing: string[] = [];
    for (let i = 0; i < 12; i++) missing.push(...blindSpots(randomScramble().join(' ')));
    expect([...new Set(missing)]).toEqual([]);
  }, 60_000);

  it('covers the flip, which is a whole-cube rotation and not a face turn', () => {
    const shown = nextTurnOf({
      step: {
        stage: 'flip',
        phase: { id: 'flip' },
        ctx: {},
        next: { rotation: 'x2' },
      } as never,
      pendingSeq: null,
      pendingIndex: 0,
      solved: false,
      earnedSolve: false,
    });
    expect(shown).not.toBeNull();
    expect(shown!.kind).toBe('rotation');
    // and it says something a child can act on, not "turn the x side"
    expect(shown!.kind === 'rotation' && shown!.main).toBe('Turn the whole cube over');
  });

  it('says nothing once the cube is solved for real', () => {
    const shown = nextTurnOf({
      step: null,
      pendingSeq: null,
      pendingIndex: 0,
      solved: true,
      earnedSolve: true,
    });
    expect(shown).toBeNull();
  });

  it('reports a half turn as a single quarter turn, matching what Do it plays', () => {
    const shown = nextTurnOf({
      step: { stage: 'cross', phase: { id: 'x' }, ctx: {}, next: { seq: ['F2'], note: '' } } as never,
      pendingSeq: null,
      pendingIndex: 0,
      solved: false,
      earnedSolve: false,
    });
    expect(shown!.kind === 'turn' && shown!.move).toBe('F');
  });
});
