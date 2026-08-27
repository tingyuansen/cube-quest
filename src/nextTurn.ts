// ---------------------------------------------------------------------------
// The one thing the coach wants next.
//
// The coach panel, the move pad and the badge over the cube all need to agree
// on this, and all three used to work it out for themselves — which is how the
// badge and the highlighted button could disagree. One source, one answer.
// ---------------------------------------------------------------------------
import { useCubeStore, toQuarterTurns } from './store';
import { faceWord } from './viewer';
import type { FaceName } from './viewer';
import type { CoachStep } from './lib/cube/phases';

/** Whole-cube rotations: a change of viewpoint, not a turn of a layer. */
const ROTATION_LABEL: Record<string, { main: string; detail: string }> = {
  x2: { main: 'Turn the whole cube over', detail: 'so the flower comes up on top' },
  y2: { main: 'Spin the whole cube round', detail: 'to face the other way' },
  y: { main: 'Spin the whole cube round', detail: 'to face the other way' },
  "y'": { main: 'Spin the whole cube round', detail: 'to face the other way' },
};

export type NextTurn =
  | {
      kind: 'turn';
      /** the move in cube notation, always a quarter turn (e.g. "R", "U'") */
      move: string;
      /** the physical face it turns */
      face: FaceName;
      /** what the viewer would call that face right now ("right", "top", …) */
      word: string;
      /** true when the turn goes anti-clockwise */
      prime: boolean;
    }
  | {
      /** the whole cube is turned over or round — the flip step. This case used
       * to be missing, so the badge quietly disappeared for the one step that
       * is itself a change of view, which is the most confusing place to lose
       * your instructions. */
      kind: 'rotation';
      move: string;
      main: string;
      detail: string;
    };

export interface NextTurnInput {
  step: CoachStep | null;
  pendingSeq: string[] | null;
  pendingIndex: number;
  solved: boolean;
  earnedSolve: boolean;
}

/** The pure half, so a test can check that the coach never leaves the learner
 * without an instruction. See nextTurn.test.ts. */
export function nextTurnOf({
  step,
  pendingSeq,
  pendingIndex,
  solved,
  earnedSolve,
}: NextTurnInput): NextTurn | null {
  if (solved && earnedSolve) return null;

  let move: string | null = null;
  if (pendingSeq && pendingIndex < pendingSeq.length) {
    move = pendingSeq[pendingIndex];
  } else if (step?.next) {
    move = 'rotation' in step.next ? step.next.rotation : (toQuarterTurns(step.next.seq)[0] ?? null);
  }
  if (!move) return null;

  const rotation = ROTATION_LABEL[move];
  if (rotation) return { kind: 'rotation', move, ...rotation };

  if (!'UDFBRL'.includes(move[0])) return null;
  const face = move[0] as FaceName;
  return { kind: 'turn', move, face, word: faceWord(face), prime: move.endsWith("'") };
}

export function useNextTurn(): NextTurn | null {
  const step = useCubeStore((s) => s.step);
  const pendingSeq = useCubeStore((s) => s.pendingSeq);
  const pendingIndex = useCubeStore((s) => s.pendingIndex);
  const solved = useCubeStore((s) => s.solved);
  const earnedSolve = useCubeStore((s) => s.earnedSolve);
  return nextTurnOf({ step, pendingSeq, pendingIndex, solved, earnedSolve });
}
