import { useEffect, useMemo, useState } from 'react';
import { useCubeStore } from '../store';
import { validateCube, emptyFaces, EMPTY_COLOR } from '../validate';
import { solvedState, randomScramble, applyAlg, FACE_INDEX } from '../lib/cube/engine';
import type { Face } from '../lib/cube/engine';
import Cube3D, { UNPAINTED } from './Cube3D';

const PALETTE: { idx: number; name: string; hex: string }[] = [
  { idx: 0, name: 'white', hex: '#f4f6f8' },
  { idx: 1, name: 'yellow', hex: '#ffd02f' },
  { idx: 2, name: 'green', hex: '#27c26b' },
  { idx: 3, name: 'blue', hex: '#2a7fff' },
  { idx: 4, name: 'red', hex: '#f03e3e' },
  { idx: 5, name: 'orange', hex: '#ff8c2e' },
];
const HEX_OF: Record<number, string> = Object.fromEntries(PALETTE.map((p) => [p.idx, p.hex]));
const NAME_OF: Record<number, string> = Object.fromEntries(PALETTE.map((p) => [p.idx, p.name]));

/** The face you look at, in the order you naturally work round the cube. Each
 * face's centre colour is fixed by the scheme, which is what makes these
 * labels unambiguous — "the white side", not "the U face of a paper net". */
const FACE_TOUR: { face: Face; label: string; colour: number }[] = [
  { face: 'U', label: 'Up', colour: 0 },
  { face: 'F', label: 'Front', colour: 2 },
  { face: 'R', label: 'Right', colour: 4 },
  { face: 'B', label: 'Back', colour: 3 },
  { face: 'L', label: 'Left', colour: 5 },
  { face: 'D', label: 'Down', colour: 1 },
];

/** The 6 centre facelets, fixed by the colour scheme. */
const CENTRE_FIDS = new Set(PALETTE.map((p) => p.idx * 9 + 4));
const PAINTABLE = 54 - CENTRE_FIDS.size;

/** A blank cube with the six centres already filled in. */
function startingCells(): number[] {
  const cells = emptyFaces();
  for (const { idx } of PALETTE) cells[idx * 9 + 4] = idx;
  return cells;
}

/** How many stickers of `face` are still unpainted. */
function remainingOn(cells: number[], face: Face): number {
  const base = FACE_INDEX[face] * 9;
  let n = 0;
  for (let i = 0; i < 9; i++) {
    if (!CENTRE_FIDS.has(base + i) && cells[base + i] === EMPTY_COLOR) n++;
  }
  return n;
}

export default function CubeInput({ onClose }: { onClose: () => void }) {
  const loadState = useCubeStore((s) => s.loadState);
  const [cells, setCells] = useState<number[]>(startingCells);
  const [selected, setSelected] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [viewFace, setViewFace] = useState<Face>('U');

  // Escape closes the modal, matching the ✕ button and the backdrop click
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // 1-6 pick a colour without leaving the cube
      const n = Number(e.key);
      if (n >= 1 && n <= 6) setSelected(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // unpainted stickers render as UNPAINTED (neutral grey) rather than
  // defaulting to white, which would read as "already painted white"
  const previewState = useMemo(
    () => new Uint8Array(cells.map((c) => (c === EMPTY_COLOR ? UNPAINTED : c))),
    [cells],
  );

  const paintSticker = (faceletId: number) => {
    if (CENTRE_FIDS.has(faceletId)) return; // centres are fixed
    setCells((prev) => {
      const next = prev.slice();
      next[faceletId] = selected;
      return next;
    });
    setError(null);
  };

  const filled = cells.filter((c, i) => c !== EMPTY_COLOR && !CENTRE_FIDS.has(i)).length;
  const done = filled === PAINTABLE;

  const submit = () => {
    if (!done) {
      setError(`Paint every sticker first — ${filled}/${PAINTABLE} done.`);
      return;
    }
    const result = validateCube(new Uint8Array(cells));
    if (!result.ok) {
      setError(result.error ?? 'This is not a valid cube.');
      return;
    }
    loadState(new Uint8Array(cells));
    onClose();
  };

  const fillScramble = () => {
    setCells(Array.from(applyAlg(solvedState(), randomScramble().join(' '))));
    setError(null);
  };

  const clear = () => {
    setCells(startingCells());
    setError(null);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="cube-input glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cube-input-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cube-input-head">
          <div>
            <h2 id="cube-input-title">Input your cube</h2>
            <p className="cube-input-sub">
              Pick a colour, then click the stickers on the cube. Drag to spin it, or
              use the buttons below to jump to a side. The six centres are already
              set — on a real cube they never move, so they're your compass.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="cube-input-body">
          <div className="paint-stage">
            <Cube3D
              view={previewState}
              highlightPos={null}
              onCubieClick={() => {}}
              onStickerClick={paintSticker}
              viewFace={viewFace}
              interactive={false}
            />
            <div className="paint-brush" aria-hidden="true">
              <span className="paint-brush-dot" style={{ background: HEX_OF[selected] }} />
              painting {NAME_OF[selected]}
            </div>
          </div>

          <div className="paint-side">
            <div className="paint-group">
              <h3>Colour</h3>
              <div className="palette" role="radiogroup" aria-label="Sticker colour">
                {PALETTE.map((p, i) => (
                  <button
                    key={p.idx}
                    className={`palette-swatch${selected === p.idx ? ' active' : ''}`}
                    style={{ background: p.hex }}
                    onClick={() => setSelected(p.idx)}
                    role="radio"
                    aria-checked={selected === p.idx}
                    title={`${p.name} (press ${i + 1})`}
                    aria-label={p.name}
                  />
                ))}
              </div>
            </div>

            <div className="paint-group">
              <h3>Go to a side</h3>
              <div className="face-tour">
                {FACE_TOUR.map(({ face, label, colour }) => {
                  const left = remainingOn(cells, face);
                  return (
                    <button
                      key={face}
                      className={`face-btn${viewFace === face ? ' active' : ''}${
                        left === 0 ? ' complete' : ''
                      }`}
                      onClick={() => setViewFace(face)}
                      title={`Look at the ${NAME_OF[colour]}-centre side`}
                    >
                      <span className="face-dot" style={{ background: HEX_OF[colour] }} />
                      <span className="face-name">{label}</span>
                      <span className="face-left">{left === 0 ? '✓' : left}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="paint-tip">
              Tip: hold your cube with <b>white up</b> and <b>green facing you</b> — then
              what you see matches what's on screen.
            </p>
          </div>
        </div>

        <div className="cube-input-foot">
          <div className={`cube-input-status${error ? ' error' : ''}`} role="status">
            {error ?? `${filled}/${PAINTABLE} stickers painted`}
          </div>
          <div className="cube-input-actions">
            <button className="ghost-btn" onClick={clear}>Clear</button>
            <button className="ghost-btn" onClick={fillScramble}>Random scramble</button>
            <button className="primary-btn" onClick={submit} disabled={!done}>
              Start coaching
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
