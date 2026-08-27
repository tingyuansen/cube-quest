// ---------------------------------------------------------------------------
// The one turn the coach wants next.
//
// The coach panel, the move pad and the badge over the cube all need to agree
// on this, and all three used to work it out for themselves — which is how the
// badge and the highlighted button could disagree. One source, one answer.
// ---------------------------------------------------------------------------
import { useCubeStore, toQuarterTurns } from './store';
import { faceWord } from './viewer';
import type { FaceName } from './viewer';

export interface NextTurn {
  /** the move in cube notation, always a quarter turn (e.g. "R", "U'") */
  move: string;
  /** the physical face it turns */
  face: FaceName;
  /** what the viewer would call that face right now ("right", "top", …) */
  word: string;
  /** true when the turn goes anti-clockwise */
  prime: boolean;
}

export function useNextTurn(): NextTurn | null {
  const step = useCubeStore((s) => s.step);
  const pendingSeq = useCubeStore((s) => s.pendingSeq);
  const pendingIndex = useCubeStore((s) => s.pendingIndex);
  const solved = useCubeStore((s) => s.solved);
  const earnedSolve = useCubeStore((s) => s.earnedSolve);

  if (solved && earnedSolve) return null;

  const move =
    pendingSeq && pendingIndex < pendingSeq.length
      ? pendingSeq[pendingIndex]
      : step?.next && 'seq' in step.next
        ? (toQuarterTurns(step.next.seq)[0] ?? null)
        : null;

  if (!move || !'UDFBRL'.includes(move[0])) return null;
  const face = move[0] as FaceName;
  return { move, face, word: faceWord(face), prime: move.endsWith("'") };
}
