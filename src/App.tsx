import { useCallback, useEffect, useState } from 'react';
import { useCubeStore, useView } from './store';
import Cube3D from './components/Cube3D';
import CoachPanel from './components/CoachPanel';
import MovePad from './components/MovePad';
import LessonPanel from './components/LessonPanel';
import PieceFinder, { pickTarget, checkClick } from './components/PieceFinder';
import DemoMode from './components/DemoMode';
import CubeInput from './components/CubeInput';
import NextTurnBadge from './components/NextTurnBadge';
import { pieceAt } from './lib/cube/phases';
import { rotateView } from './viewControls';
import { getViewerState } from './viewer';
import type { Vec3 } from './lib/cube/engine';

export default function App() {
  const view = useView();
  const requestMove = useCubeStore((s) => s.requestMove);
  const scramble = useCubeStore((s) => s.scramble);
  const reset = useCubeStore((s) => s.reset);
  const solved = useCubeStore((s) => s.solved);
  const earnedSolve = useCubeStore((s) => s.earnedSolve);
  const doNext = useCubeStore((s) => s.doNext);
  const [highlight, setHighlight] = useState<Vec3 | null>(null);
  const [showFinder, setShowFinder] = useState(false);
  const [finderTarget, setFinderTarget] = useState(() => pickTarget(view));
  const [finderMsg, setFinderMsg] = useState<string | null>(null);
  const [finderScore, setFinderScore] = useState(0);
  const [inputOpen, setInputOpen] = useState(false);

  /** Ask for a fresh piece. The answer stays hidden — that's the exercise;
   * the Hint button is what reveals it. */
  const newFinderTarget = useCallback(() => {
    setFinderTarget(pickTarget(view));
    setFinderMsg(null);
    setHighlight(null);
  }, [view]);

  const revealFinderTarget = useCallback(() => {
    setHighlight(pieceAt(view, finderTarget.key));
  }, [view, finderTarget]);

  const onCubieClick = useCallback(
    (p: Vec3) => {
      if (!showFinder) return;
      const { ok, msg } = checkClick(view, p, finderTarget);
      setFinderMsg(msg);
      if (ok) {
        setFinderScore((s) => s + 1);
        // flash the piece they just found, then move on to a fresh hidden one
        setHighlight(pieceAt(view, finderTarget.key));
        window.setTimeout(() => {
          setFinderTarget(pickTarget(view));
          setFinderMsg(null);
          setHighlight(null);
        }, 700);
      }
    },
    [showFinder, view, finderTarget],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (inputOpen) return; // modal open — don't steer the cube
      if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
      // Space/Enter belong to whatever control has focus; only claim them when
      // focus is on the page itself
      const el = document.activeElement;
      const onControl =
        el instanceof HTMLElement &&
        (el.tagName === 'BUTTON' ||
          el.tagName === 'INPUT' ||
          el.tagName === 'SUMMARY' ||
          el.isContentEditable);
      const k = e.key.toLowerCase();
      // viewer-relative: u/d/f/b/l/r mean top/bottom/front/back/left/right as seen
      const viewer = getViewerState();
      const viewerKeys: Record<string, string> = {
        u: viewer.top, d: viewer.bottom, f: viewer.front, b: viewer.back,
        l: viewer.left, r: viewer.right,
      };
      if (viewerKeys[k]) {
        e.preventDefault();
        requestMove(e.shiftKey ? `${viewerKeys[k]}'` : viewerKeys[k]);
        return;
      }
      if (e.key === ' ' && !onControl) {
        e.preventDefault();
        if (!e.repeat) doNext();
      }
      if (e.key === 'ArrowLeft') rotateView(0.35);
      if (e.key === 'ArrowRight') rotateView(-0.35);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestMove, doNext, inputOpen]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">🧊</span>
          <div>
            <h1>Cube Quest</h1>
            <p className="tagline">Nine little steps to a finished cube.</p>
          </div>
        </div>
        <div className="topbar-actions">
          <DemoMode />
          <button className="ghost-btn" onClick={() => setInputOpen(true)}>
            <span className="btn-icon">🎨</span> My own cube
          </button>
          <button className="ghost-btn" onClick={scramble}>
            <span className="btn-icon">🎲</span> Mix it up
          </button>
          <button
            className="ghost-btn"
            onClick={reset}
            title="Put the cube back to finished and start again"
          >
            <span className="btn-icon">⭯</span> Start over
          </button>
        </div>
      </header>

      {inputOpen && <CubeInput onClose={() => setInputOpen(false)} />}

      <main className="layout">
        <section className="cube-col">
          <div className="cube-stage glass">
            <Cube3D view={view} highlightPos={highlight} onCubieClick={onCubieClick} />
            {solved && earnedSolve && (
              <div className="cube-overlay">
                <div className="solved-badge">SOLVED 🎉</div>
              </div>
            )}
            <div className="view-controls">
              <button className="view-btn" onClick={() => rotateView(0.5)} title="Rotate view left">⟲</button>
              <button className="view-btn" onClick={() => rotateView(-0.5)} title="Rotate view right">⟳</button>
            </div>
            <NextTurnBadge />
            <div className="cube-tip">drag a row to turn it · drag the dark part to spin it round</div>
          </div>
          <MovePad />
        </section>

        <aside className="side-col">
          <CoachPanel />
          <LessonPanel />
          <div className="finder-toggle">
            <button
              className={`ghost-btn${showFinder ? ' active' : ''}`}
              aria-expanded={showFinder}
              onClick={() => {
                setShowFinder((s) => !s);
                if (showFinder) setHighlight(null);
                else newFinderTarget();
              }}
            >
              🔍 Find the piece{showFinder ? ' — hide' : ''}
            </button>
            {showFinder && (
              <PieceFinder
                target={finderTarget}
                message={finderMsg}
                score={finderScore}
                onHint={revealFinderTarget}
                onNew={newFinderTarget}
              />
            )}
          </div>
        </aside>
      </main>

      <footer className="footer">
        <p>
          Keyboard: <kbd>U</kbd> <kbd>D</kbd> <kbd>F</kbd> <kbd>B</kbd> <kbd>R</kbd>{' '}
          <kbd>L</kbd> turn the side you can see · hold <kbd>Shift</kbd> to turn it the
          other way · <kbd>Space</kbd> does the next turn for you · <kbd>←</kbd>{' '}
          <kbd>→</kbd> spin the cube round
        </p>
      </footer>
    </div>
  );
}
