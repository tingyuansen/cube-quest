// ---------------------------------------------------------------------------
// The coach must never argue with itself.
//
// coach.test.ts drives the coach by applying each suggestion in one go. The app
// does not: it plays a plan one turn at a time and re-analyzes after every
// single turn. That gap hid a family of bugs where the coach suggested a turn
// and then, looking at the half-finished state, suggested undoing it — forever.
// These tests drive the coach exactly the way the app does.
// ---------------------------------------------------------------------------
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAlg, randomScramble, solvedState, stateHash } from './engine';
import { analyze, cubeSolved, STAGE_SOLVED, STAGE_ORDER } from './phases';
import type { StageId } from './phases';
import { applyUserMove, frameState, rotateFrame, IDENTITY_FRAME } from './frame';
import { toQuarterTurns } from '../../store';

const ROTATIONS = new Set(['x2', 'y2', 'y', "y'"]);
const inverseOf = (m: string) => (m.endsWith("'") ? m[0] : m.endsWith('2') ? m : `${m}'`);
const quarters = (m: string) => (m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1);

/**
 * Quarter turns spent on runs of the same side that did not need them.
 *
 * Turning one side four times clockwise gets you nowhere, and three times gets
 * you where one turn the other way would have. Neither shows up as a turn
 * followed by its own inverse, which is why an earlier check missed them
 * entirely: the waste sat at the SEAM between two plans, where `simplifyMoves`
 * — which only ever sees inside one plan — could not reach.
 */
function wastedTurns(history: string[]): number {
  const turns = history.filter((m) => !ROTATIONS.has(m));
  let wasted = 0;
  for (let i = 0; i < turns.length; ) {
    let j = i;
    while (j + 1 < turns.length && turns[j + 1][0] === turns[i][0]) j++;
    const run = turns.slice(i, j + 1);
    const net = run.reduce((a, m) => (a + quarters(m)) % 4, 0);
    const needed = net === 0 ? 0 : net === 2 ? 2 : 1;
    wasted += Math.max(0, run.length - needed);
    i = j + 1;
  }
  return wasted;
}

interface Run {
  turns: number;
  /** quarter turns spent on same-side runs that achieved nothing */
  wasted: number;
  solved: boolean;
  /** turns immediately undone by the very next turn */
  undoPairs: string[];
  /** how often the cube came back to a position it had already been in */
  revisits: number;
  stoppedAt: string;
}

/**
 * Play a scramble exactly as the app does: commit to the coach's plan, play it
 * one turn at a time, re-analyze when it runs out. `interfereEvery` simulates a
 * learner turning a face of their own accord now and then, which throws the
 * plan away and forces the coach to re-think from a state it did not choose.
 */
function play(scramble: string, interfereEvery = 0, budget = 700): Run {
  let physical = applyAlg(solvedState(), scramble);
  let frame = IDENTITY_FRAME;
  let flipped = false;
  const completed = new Set<StageId>();
  const history: string[] = [];
  const seen = new Set<string>();
  let plan: string[] | null = null;
  let planIndex = 0;
  let phaseId: string | undefined;
  const undoPairs: string[] = [];
  let revisits = 0;
  let stoppedAt = 'budget';
  let justInterfered = false;

  for (let guard = 0; guard < budget; guard++) {
    const view = frameState(physical, frame);
    if (cubeSolved(view)) {
      stoppedAt = 'solved';
      break;
    }

    let move: string | null = null;
    const interfere =
      interfereEvery > 0 && history.length > 0 && history.length % interfereEvery === 0;
    if (interfere && !justInterfered) {
      justInterfered = true;
      const faces = ['U', 'D', 'F', 'B', 'R', 'L'];
      move = `${faces[history.length % 6]}${history.length % 3 === 0 ? "'" : ''}`;
      plan = null;
      planIndex = 0;
      phaseId = undefined;
    } else {
      justInterfered = false;
      if (plan && planIndex < plan.length) {
        move = plan[planIndex++];
      } else {
        plan = null;
        planIndex = 0;
        const step = analyze(view, flipped, completed, phaseId);
        if (!step) {
          stoppedAt = 'no-step';
          break;
        }
        if (!step.next) {
          stoppedAt = `no-move:${step.stage}/${step.phase.id}`;
          break;
        }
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
      }
    }
    if (!move) {
      stoppedAt = 'empty-plan';
      break;
    }

    const prev = history[history.length - 1];
    if (prev && !ROTATIONS.has(move) && !ROTATIONS.has(prev) && move === inverseOf(prev)) {
      undoPairs.push(`${prev} then ${move}`);
    }

    if (ROTATIONS.has(move)) {
      frame = rotateFrame(frame, move);
      if (move === 'x2') flipped = !flipped;
    } else {
      physical = applyUserMove(physical, frame, move);
    }
    history.push(move);

    const key = `${stateHash(frameState(physical, frame))}|${flipped}`;
    if (seen.has(key)) revisits++;
    else seen.add(key);
  }

  return {
    turns: history.filter((m) => !ROTATIONS.has(m)).length,
    wasted: wastedTurns(history),
    solved: cubeSolved(frameState(physical, frame)),
    undoPairs,
    revisits,
    stoppedAt,
  };
}

describe('the coach does not argue with itself', () => {
  const TRIALS = 25;

  // Every assertion below looks at the same set of solves. Running a fresh
  // batch per assertion did the same expensive work four times over, which on
  // a slow runner blocked the worker's event loop long enough for vitest's own
  // heartbeat to time out — all tests passing, whole run reported as failed.
  const clean: Run[] = [];
  const interrupted: Run[] = [];

  beforeAll(async () => {
    for (let i = 0; i < TRIALS; i++) {
      clean.push(play(randomScramble().join(' ')));
      interrupted.push(play(randomScramble().join(' '), 40, 400));
      // hand the event loop back between solves so the worker stays responsive
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }, 240_000);

  it('solves every scramble when its plans are followed', () => {
    const failures = clean
      .filter((r) => !r.solved)
      .map((r) => `stopped at ${r.stoppedAt} after ${r.turns} turns`);
    expect(failures).toEqual([]);
  });

  it('never suggests a turn and then immediately undoes it', () => {
    // A handful at plan boundaries is tolerable; the bug this guards against
    // produced hundreds, and never terminated.
    const offenders = clean.filter((r) => r.undoPairs.length > 3).map((r) => r.undoPairs.join(', '));
    expect(offenders).toEqual([]);
    const total = clean.reduce((n, r) => n + r.undoPairs.length, 0);
    expect(total).toBeLessThanOrEqual(TRIALS); // at most ~1 per solve on average
  });

  it('does not wander back through positions it has already been in', () => {
    const revisits = clean.reduce((n, r) => n + r.revisits, 0);
    expect(revisits).toBeLessThanOrEqual(TRIALS * 2);
  });

  it('does not turn one side round in circles', () => {
    // Nearly nine tenths of all wasted turning used to come from a single seam:
    // the daisy dropped an edge by turning a side twice, then fetching the next
    // edge started by turning that same side again. Planning the fetch and the
    // drop together let simplifyMoves collapse it.
    const total = clean.reduce((n, r) => n + r.wasted, 0);
    const turns = clean.reduce((n, r) => n + r.turns, 0);
    expect(total / turns).toBeLessThan(0.02); // under 2% of the solve
    expect(Math.max(...clean.map((r) => r.wasted))).toBeLessThanOrEqual(8);
  });

  it('solves in a sane number of turns', () => {
    const total = clean.reduce((n, r) => n + r.turns, 0);
    const worst = clean.reduce((n, r) => Math.max(n, r.turns), 0);
    // layer-by-layer is normally 100-150 turns; this catches the coach
    // silently regressing into taking the scenic route
    expect(total / TRIALS).toBeLessThan(200);
    expect(worst).toBeLessThan(280);
  });

  it('keeps making progress after the learner turns a face of their own', () => {
    // Not a promise to finish — a learner who keeps interrupting can outpace
    // any repair — but the coach must never lock up or run out of ideas.
    for (const run of interrupted) {
      expect(run.stoppedAt === 'solved' || run.stoppedAt === 'budget').toBe(true);
    }
  });
});
