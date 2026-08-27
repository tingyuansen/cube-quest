import { useSyncExternalStore } from 'react';
import { useCubeStore, toQuarterTurns } from '../store';
import { useView } from '../store';
import { getViewerState, subscribeViewer, translateToViewer, describeMoveViewer, faceWord } from '../viewer';
import { centerColorOf } from '../lib/cube/phases';
import type { StageId } from '../lib/cube/phases';

const STAGE_LABEL: Record<StageId, string> = {
  daisy: 'Step 1 · The flower',
  flip: 'Step 2 · Turn it over',
  cross: 'Step 3 · White cross',
  corners: 'Step 4 · White corners',
  middle: 'Step 5 · Middle row',
  yellowCross: 'Step 6 · Yellow plus',
  yellowEdges: 'Step 7 · Match the sides',
  yellowCornersPos: 'Step 8 · Corners home',
  yellowCornersOrient: 'Step 9 · Last twists',
};

function stageLabel(id: StageId): string {
  return STAGE_LABEL[id];
}

export default function CoachPanel() {
  const viewer = useSyncExternalStore(subscribeViewer, getViewerState);
  const step = useCubeStore((s) => s.step);
  const solved = useCubeStore((s) => s.solved);
  const earnedSolve = useCubeStore((s) => s.earnedSolve);
  const toast = useCubeStore((s) => s.toast);
  const hintLevel = useCubeStore((s) => s.hintLevel);
  const setHintLevel = useCubeStore((s) => s.setHintLevel);
  const doNext = useCubeStore((s) => s.doNext);
  const scramble = useCubeStore((s) => s.scramble);
  const undo = useCubeStore((s) => s.undo);
  // subscribed, not read via getState(): the button must re-render when the
  // history empties or fills
  const canUndo = useCubeStore((s) => s.history.length > 0);
  const view = useView();

  const phase = step?.phase;

  // the multi-move suggestion being stepped through (one move at a time):
  // pendingSeq is the full sequence; pendingIndex is the next move to apply
  const pendingSeq = useCubeStore((s) => s.pendingSeq);
  const pendingIndex = useCubeStore((s) => s.pendingIndex);

  const inPending = pendingSeq && pendingIndex < pendingSeq.length;
  // quarter turns, matching what "do it" will actually play (see toQuarterTurns)
  const currentMove = inPending
    ? pendingSeq![pendingIndex]
    : step?.next && 'seq' in step.next
      ? toQuarterTurns(step.next.seq)[0] ?? null
      : null;

  // the color of the face currently facing the viewer
  const frontColor = centerColorOf(view, viewer.front);
  const frontHex =
    ({ white: '#f4f6f8', yellow: '#ffd02f', green: '#27c26b', blue: '#2a7fff', red: '#f03e3e', orange: '#ff8c2e' } as Record<string, string>)[frontColor] ?? '#888';

  return (
    <div className="coach-panel glass">
      <div className="coach-head">
        <div className="coach-badge"><span className="btn-icon">🧑‍🏫</span> Coach</div>
        <div className="hint-row">
          {['Why?', 'What now?', 'Show me'].map((label, i) => (
            <button
              key={label}
              className={`hint-btn${hintLevel === i + 1 ? ' active' : ''}`}
              onClick={() => setHintLevel(i + 1)}
              title={
                ['Tell me why it works', 'Tell me what to do now', 'Show me the exact turn'][i]
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="viewer-indicator">
        <span className="viewer-dot" style={{ background: frontHex }} />
        the <b>{faceWord(viewer.front)}</b> side is facing you
      </div>

      {solved ? (
        <div className="solved-card">
          {earnedSolve ? (
            <>
              <div className="solved-title">🎉 You did it!</div>
              <p>
                Every side is one colour. You solved the whole cube — and you
                worked it out step by step, not by remembering a big list.
              </p>
            </>
          ) : (
            <>
              <div className="solved-title">Ready when you are</div>
              <p>
                This cube is already done, so there is nothing to solve. Press
                mix it up and we will start at step one.
              </p>
            </>
          )}
          <button className="primary-btn" onClick={scramble}>
            {earnedSolve ? 'Play again' : 'Mix it up'}
          </button>
        </div>
      ) : phase ? (
        <>
          <div className="phase-title">
            <span className="phase-stage">{stageLabel(step!.stage)}</span>
            <span className="phase-name">{translateToViewer(phase.title)}</span>
          </div>

          <div className="coach-message">
            <p className="instruction">{translateToViewer(phase.instruction(view, step!.ctx))}</p>
            {hintLevel >= 1 && (
              <details className="concept" open={hintLevel >= 2}>
                <summary>Why does this work?</summary>
                <p>{translateToViewer(phase.concept)}</p>
              </details>
            )}
            {hintLevel >= 2 && (
              <p className="specific">💡 {translateToViewer(phase.specific(view, step!.ctx))}</p>
            )}
            {hintLevel >= 3 && currentMove && (
              <p className="move-note">
                ➡️ <b>{currentMove.replace(/[UDFBRL]/g, (c) => faceWord(c as never))}</b> —{' '}
                {describeMoveViewer(currentMove)}
              </p>
            )}
          </div>

          <div className="coach-actions">
            <button className="primary-btn" onClick={doNext}>
              {hintLevel >= 3 ? 'Do this turn' : 'Show me the next turn'}
            </button>
            <button className="ghost-btn" onClick={undo} disabled={!canUndo}>
              ↩ Go back
            </button>
          </div>
        </>
      ) : (
        <p className="instruction">Having a look…</p>
      )}

      {toast && <div className="toast">{translateToViewer(toast)}</div>}
    </div>
  );
}
