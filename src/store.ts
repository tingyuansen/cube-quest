// ---------------------------------------------------------------------------
// App state: physical cube + view frame + coach step + history + persistence.
// The cube engine never rotates the physical state; the view is
// frameState(physical, frame). All coach analysis runs on the view.
// ---------------------------------------------------------------------------
import { create } from 'zustand';
import { useMemo } from 'react';
import {
  solvedState,
  applyAlg,
  randomScramble,
  inverseAlg,
} from './lib/cube/engine';
import {
  frameState,
  applyUserMove,
  rotateFrame,
  IDENTITY_FRAME,
} from './lib/cube/frame';
import type { Frame } from './lib/cube/frame';
import {
  analyze,
  cubeSolved,
  STAGE_SOLVED,
  STAGE_ORDER,
} from './lib/cube/phases';
import type { CoachStep, StageId } from './lib/cube/phases';
import { enqueueMove, registerTurnHandler } from './turnQueue';

const ROTATION_MOVES = new Set(['x2', 'y2', 'y', "y'"]);

/**
 * Split a plan into single quarter turns.
 *
 * "F2" is one move in cube notation but two turns of the hand, and the
 * animation only ever swings a layer through 90 degrees — so a plan containing
 * F2 looked like it turned once and landed twice. Stepping through the plan a
 * quarter turn at a time keeps "next move" honest: one press, one turn, one
 * thing to watch. Whole-cube rotations are left alone; they are a change of
 * viewpoint, not a turn, and belong together.
 */
export function toQuarterTurns(seq: string[]): string[] {
  const out: string[] = [];
  for (const m of seq) {
    if (!ROTATION_MOVES.has(m) && m.length === 2 && m[1] === '2') {
      out.push(m[0], m[0]);
    } else {
      out.push(m);
    }
  }
  return out;
}

/** Human-readable stage names for praise messages. */
const STAGE_NAME: Record<StageId, string> = {
  daisy: 'the flower',
  flip: 'turning it over',
  cross: 'the white cross',
  corners: 'the white corners',
  middle: 'the middle row',
  yellowCross: 'the yellow plus',
  yellowEdges: 'matching the sides',
  yellowCornersPos: 'getting the corners home',
  yellowCornersOrient: 'the last twists',
};

interface Persisted {
  physical: number[];
  frame: number[] | null;
  flipped: boolean;
  completed: StageId[];
  history: string[];
  hintLevel: number;
  earnedSolve: boolean;
}

const STORAGE_KEY = 'cube-quest-save-v1';
/** The app was called Cube Logic before; a half-finished cube saved under the
 * old key is still perfectly good, so read it once rather than throwing away
 * someone's progress over a rename. */
const LEGACY_STORAGE_KEY = 'cube-logic-save-v1';

function loadPersisted(): Persisted | null {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Persisted;
  } catch {
    return null;
  }
}

export interface CubeStore {
  physical: Uint8Array;
  frame: Frame | null;
  flipped: boolean;
  completed: Set<StageId>;
  history: string[];
  hintLevel: number;
  /** the coach's current suggestion (null when solved) */
  step: CoachStep | null;
  /** the phase the coach is working on; fed back into analyze so a mid-plan
   * re-analysis stays on the same target instead of flip-flopping */
  phaseId: string | undefined;
  /** transient praise / nudge line */
  toast: string | null;
  solved: boolean;
  /** true when the cube reached `solved` through moves, rather than by Reset
   * loading an already-solved cube. Only an earned solve gets the fanfare. */
  earnedSolve: boolean;
  /** the most recently applied view move (for the friendly readout) */
  lastMove: string | null;
  /** multi-move suggestion currently being stepped through, one move at a time */
  pendingSeq: string[] | null;
  /** index of the next move in pendingSeq to apply */
  pendingIndex: number;
  /** apply a single view-frame move immediately (internal — animation calls this) */
  applyMove: (m: string) => void;
  /** queue a single view-frame move through the 3D animation (user action) */
  requestMove: (m: string) => void;
  /** queue the coach's next suggestion ONE MOVE at a time; returns whether anything was queued */
  doNext: () => boolean;
  /** consecutive manual moves that didn't follow the coach's suggestion */
  offTrack: number;
  undo: () => void;
  scramble: () => void;
  reset: () => void;
  /** load a user-provided physical state (e.g. from the color input) */
  loadState: (state: Uint8Array) => void;
  setHintLevel: (n: number) => void;
  clearToast: () => void;
}

function recompute(
  physical: Uint8Array,
  frame: Frame | null,
  flipped: boolean,
  completed: Set<StageId>,
  phaseId?: string,
): { step: CoachStep | null; solved: boolean } {
  const view = frameState(physical, frame);
  const solved = cubeSolved(view);
  if (solved) return { step: null, solved };
  const step = analyze(view, flipped, completed, phaseId);
  // mark stages strictly before the current one as finished for good
  if (step) {
    const curIdx = STAGE_ORDER.indexOf(step.stage);
    for (const id of STAGE_ORDER) {
      if (id === 'daisy' || id === 'flip') continue;
      if (STAGE_ORDER.indexOf(id) < curIdx && STAGE_SOLVED[id](view)) completed.add(id);
    }
  }
  return { step, solved };
}

function persist(state: {
  physical: Uint8Array;
  frame: Frame | null;
  flipped: boolean;
  completed: Set<StageId>;
  history: string[];
  hintLevel: number;
  earnedSolve: boolean;
}) {
  try {
    const data: Persisted = {
      physical: Array.from(state.physical),
      frame: state.frame ? Array.from(state.frame) : null,
      flipped: state.flipped,
      completed: [...state.completed],
      history: state.history,
      hintLevel: state.hintLevel,
      earnedSolve: state.earnedSolve,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // storage unavailable — fine
  }
}

const saved = loadPersisted();
const initialPhysical = saved
  ? new Uint8Array(saved.physical)
  : applyAlg(solvedState(), randomScramble().join(' '));
const initialFrame: Frame | null = saved?.frame ? new Int32Array(saved.frame) : IDENTITY_FRAME;
const initialCompleted = new Set<StageId>(saved?.completed ?? []);
const initialFlipped = saved?.flipped ?? false;
const { step: initialStep, solved: initialSolved } = recompute(
  initialPhysical,
  initialFrame,
  initialFlipped,
  initialCompleted,
);

export const useCubeStore = create<CubeStore>((set, get) => {
  const refresh = (
    physical: Uint8Array,
    frame: Frame | null,
    flipped: boolean,
    completed: Set<StageId>,
    history: string[],
    hintLevel: number,
    toast: string | null,
    offTrack = 0,
    earnedSolve = false,
    phaseId?: string,
  ) => {
    // recompute works on a fresh set so the previous state is never mutated
    const nextCompleted = new Set(completed);
    const { step, solved } = recompute(physical, frame, flipped, nextCompleted, phaseId);
    // praise: a stage finished for good, or the whole cube
    if (!solved && toast === null) {
      const newStages = [...nextCompleted].filter((id) => !completed.has(id));
      if (newStages.length > 0) {
        const id = newStages[newStages.length - 1];
        toast = `Brilliant — ${STAGE_NAME[id]} is finished! That bit is safe now.`;
      }
    }
    const next = {
      physical,
      frame,
      flipped,
      completed: nextCompleted,
      history,
      hintLevel,
      step,
      solved,
      toast,
      offTrack,
      earnedSolve,
      phaseId: step?.phase.id,
      lastMove: history[history.length - 1] ?? null,
    };
    persist(next);
    return next;
  };

  return {
    physical: initialPhysical,
    frame: initialFrame,
    flipped: initialFlipped,
    completed: initialCompleted,
    history: saved?.history ?? [],
    hintLevel: saved?.hintLevel ?? 1,
    step: initialStep,
    phaseId: initialStep?.phase.id,
    toast: null,
    solved: initialSolved,
    earnedSolve: saved?.earnedSolve ?? false,
    lastMove: saved?.history[saved?.history.length - 1] ?? null,
    pendingSeq: null,
    pendingIndex: 0,
    offTrack: 0,

    applyMove: (m) => {
      const s = get();
      // freeze only on an EARNED solve, so the celebration isn't disturbed.
      // A Reset-solved cube stays playable — turning a face from solved is how
      // you see what an algorithm actually does.
      if (s.solved && s.earnedSolve) return;
      let { physical, frame, flipped } = s;
      if (ROTATION_MOVES.has(m)) {
        frame = rotateFrame(frame, m);
        if (m === 'x2') flipped = !flipped;
      } else {
        physical = applyUserMove(physical, frame, m);
      }
      // gentle nudge: the user is exploring instead of following the hint
      let toast: string | null = null;
      let offTrack = 0;
      if (s.step && s.step.next && 'seq' in s.step.next) {
        // What the coach was actually expecting. Mid-plan that is the entry
        // just dispatched (doNext advances the index before the turn animates);
        // otherwise it is the first QUARTER turn of the suggestion — comparing
        // against the raw plan counted every half turn as going off-track,
        // which nagged the learner for doing exactly as they were told.
        const suggested =
          s.pendingSeq && s.pendingIndex > 0
            ? s.pendingSeq[s.pendingIndex - 1]
            : toQuarterTurns(s.step.next.seq)[0];
        if (suggested !== m && !ROTATION_MOVES.has(m)) {
          offTrack = s.offTrack + 1;
          if (offTrack >= 3) {
            toast =
              'Having a play is great! When you want a hand, press "Show me the next turn".';
          }
        }
      }
      set(
        refresh(
          physical,
          frame,
          flipped,
          s.completed,
          [...s.history, m],
          s.hintLevel,
          toast,
          offTrack,
          true,
          s.phaseId,
        ),
      );
    },

    requestMove: (m) => {
      const s = get();
      if (s.solved && s.earnedSolve) {
        set({ pendingSeq: null, pendingIndex: 0 });
        return;
      }
      // if the user does the next pending move by hand (drag/pad), keep
      // stepping through the same suggestion instead of abandoning it
      if (s.pendingSeq && s.pendingIndex < s.pendingSeq.length) {
        if (m === s.pendingSeq[s.pendingIndex]) {
          set({ pendingIndex: s.pendingIndex + 1 });
          enqueueMove(m);
          return;
        }
        // a different manual move breaks the sequence
        set({ pendingSeq: null, pendingIndex: 0 });
      }
      enqueueMove(m);
    },

    doNext: () => {
      const s = get();
      if (s.solved) return false;
      // continue an in-progress multi-move suggestion, one move at a time
      if (s.pendingSeq) {
        const m = s.pendingSeq[s.pendingIndex];
        if (m) {
          set({ pendingIndex: s.pendingIndex + 1 });
          enqueueMove(m);
          return true;
        }
        set({ pendingSeq: null, pendingIndex: 0 });
      }
      if (!s.step || !s.step.next) return false;
      const nxt = s.step.next;
      if ('rotation' in nxt) {
        enqueueMove(nxt.rotation);
        return true;
      }
      const seq = toQuarterTurns(nxt.seq);
      // an empty plan is not a suggestion — never enqueue undefined
      if (seq.length === 0) return false;
      if (seq.length === 1) {
        enqueueMove(seq[0]);
        return true;
      }
      // start stepping through this suggestion one turn at a time
      set({ pendingSeq: seq, pendingIndex: 1 });
      enqueueMove(seq[0]);
      return true;
    },

    undo: () => {
      const s = get();
      if (s.history.length === 0) return;
      const last = s.history[s.history.length - 1];
      const inv = ROTATION_MOVES.has(last) ? last : inverseAlg(last);
      let { physical, frame, flipped } = s;
      if (ROTATION_MOVES.has(inv)) {
        frame = rotateFrame(frame, inv);
        if (inv === 'x2') flipped = !flipped;
      } else {
        physical = applyUserMove(physical, frame, inv);
      }
      set({
        ...refresh(
          physical,
          frame,
          flipped,
          s.completed,
          s.history.slice(0, -1),
          s.hintLevel,
          'Undone! No harm at all — going back a turn is a great way to see what happened.',
          0,
          s.earnedSolve,
        ),
        pendingSeq: null,
        pendingIndex: 0,
      });
    },

    scramble: () => {
      const s = get();
      const physical = applyAlg(solvedState(), randomScramble().join(' '));
      set({
        ...refresh(
          physical,
          IDENTITY_FRAME,
          false,
          new Set(),
          [],
          s.hintLevel,
          'All mixed up! Let us start by making a flower on the top.',
        ),
        pendingSeq: null,
        pendingIndex: 0,
      });
    },

    reset: () => {
      const s = get();
      set({
        ...refresh(
          solvedState(),
          IDENTITY_FRAME,
          false,
          new Set(),
          [],
          s.hintLevel,
          null,
        ),
        pendingSeq: null,
        pendingIndex: 0,
      });
    },

    loadState: (state: Uint8Array) => {
      const s = get();
      set({
        ...refresh(
          new Uint8Array(state),
          IDENTITY_FRAME,
          false,
          new Set(),
          [],
          s.hintLevel,
          'Got your cube! I will show you what to do from here.',
        ),
        pendingSeq: null,
        pendingIndex: 0,
      });
    },

    setHintLevel: (n) => {
      const s = get();
      set({ hintLevel: n, toast: null });
      // persist the NEW level — persisting `s` would write the old one back
      persist({ ...s, hintLevel: n });
    },

    clearToast: () => set({ toast: null }),
  };
});

// dev-only: lets the browser console inspect the coach's state while debugging
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __cubeStore?: unknown }).__cubeStore = useCubeStore;
}

// Fallback turn handler: if no 3D scene is mounted (e.g. WebGL unavailable or
// the canvas is still starting), apply queued moves instantly instead of
// dropping them. The scene registers its own handler later, which wins.
registerTurnHandler((move, done) => {
  useCubeStore.getState().applyMove(move);
  done();
});

/** The current view state (what the 3D cube renders). */
export function useView(): Uint8Array {
  const physical = useCubeStore((s) => s.physical);
  const frame = useCubeStore((s) => s.frame);
  return useMemo(() => frameState(physical, frame), [physical, frame]);
}

export { STAGE_NAME };
