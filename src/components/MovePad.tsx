import { useSyncExternalStore } from 'react';
import { useCubeStore } from '../store';
import { useNextTurn } from '../nextTurn';
import { getViewerState, subscribeViewer, describeMoveViewer } from '../viewer';
import type { FaceName } from '../viewer';

const VIEWER_ORDER: { key: 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'; name: string }[] = [
  { key: 'front', name: 'Front' },
  { key: 'back', name: 'Back' },
  { key: 'left', name: 'Left' },
  { key: 'right', name: 'Right' },
  { key: 'top', name: 'Top' },
  { key: 'bottom', name: 'Bottom' },
];

export default function MovePad() {
  const viewer = useSyncExternalStore(subscribeViewer, getViewerState);
  const requestMove = useCubeStore((s) => s.requestMove);
  // an earned solve freezes the cube for the celebration; a Reset-solved cube
  // stays playable so you can explore from solved
  const frozen = useCubeStore((s) => s.solved && s.earnedSolve);
  const lastMove = useCubeStore((s) => s.lastMove);
  // matching the full move (not just the face) means the ↺ button lights up
  // when the coach wants an anti-clockwise turn
  const suggested = useNextTurn()?.move ?? null;

  return (
    <div className="movepad">
      <div className="movepad-row">
        {VIEWER_ORDER.map(({ key, name }) => {
          const face = viewer[key] as FaceName;
          return (
            <div key={key} className="movepad-face">
              <button
                className={`move-btn${suggested === face ? ' suggested' : ''}`}
                disabled={frozen}
                onClick={() => requestMove(face)}
                title={`Turn the ${key} face clockwise (${face})`}
              >
                {name}
              </button>
              <button
                className={`move-btn prime${suggested === `${face}'` ? ' suggested' : ''}`}
                disabled={frozen}
                onClick={() => requestMove(`${face}'`)}
                title={`Turn the ${key} face counter-clockwise (${face}')`}
                aria-label={`Turn the ${key} face counter-clockwise`}
              >
                ↺
              </button>
            </div>
          );
        })}
      </div>
      <div className="movepad-hint">
        {lastMove && !frozen ? (
          <span className="last-move">
            ▶ Last move: <b>{lastMove}</b> — {describeMoveViewer(lastMove)}
          </span>
        ) : (
          <span>
            Click a face to turn it, <kbd>↺</kbd> for the other way, or drag a row on
            the cube.
          </span>
        )}
      </div>
    </div>
  );
}
