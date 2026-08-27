import { useSyncExternalStore } from 'react';
import { useCubeStore } from '../store';
import { subscribeViewer, getViewerState } from '../viewer';
import { useNextTurn } from '../nextTurn';

/**
 * The next thing to do, shown over the cube itself.
 *
 * On a phone the coach panel sits below the cube, so following along meant
 * scrolling down to read the turn and back up to watch it happen. With the
 * instruction — and the button that plays it — sitting on the cube frame, a
 * child can follow the whole solve without ever looking away from the cube.
 */
export default function NextTurnBadge() {
  // re-render when the camera moves: "right" means the side you are looking at
  useSyncExternalStore(subscribeViewer, getViewerState);
  const hintLevel = useCubeStore((s) => s.hintLevel);
  const doNext = useCubeStore((s) => s.doNext);
  const next = useNextTurn();

  if (hintLevel < 3 || !next) return null;

  const isRotation = next.kind === 'rotation';
  return (
    <div className="next-turn">
      <span className="next-turn-arrow" aria-hidden="true">
        {isRotation ? '⟳' : next.prime ? '↺' : '↻'}
      </span>
      <span className="next-turn-text">
        <span className="next-turn-main">
          {isRotation ? (
            next.main
          ) : (
            <>
              Turn the <b>{next.word}</b> side
            </>
          )}
        </span>
        <span className="next-turn-dir">
          {isRotation ? next.detail : next.prime ? 'this way ↺' : 'this way ↻'}
        </span>
      </span>
      <button className="next-turn-go" onClick={doNext}>
        Do it
      </button>
    </div>
  );
}
