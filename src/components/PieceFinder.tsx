import { useMemo } from 'react';
import { readPiece, EDGE_POSITIONS, CORNER_POSITIONS } from '../lib/cube/engine';
import type { Vec3 } from '../lib/cube/engine';
import { pieceAt, colorWord } from '../lib/cube/phases';
import { useView } from '../store';

export interface FinderTarget {
  key: string;
  kind: 'edge' | 'corner';
}

export function pickTarget(view: Uint8Array): FinderTarget {
  const candidates: FinderTarget[] = [];
  for (const p of EDGE_POSITIONS) candidates.push({ key: readPiece(view, p).faceKeys, kind: 'edge' });
  for (const p of CORNER_POSITIONS) candidates.push({ key: readPiece(view, p).faceKeys, kind: 'corner' });
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function describeKey(key: string): string {
  return key.split('|').map(colorWord).join('-');
}

/** Check a clicked position against the current target; returns a message. */
export function checkClick(view: Uint8Array, p: Vec3, target: FinderTarget): { ok: boolean; msg: string } {
  const pc = readPiece(view, p);
  if (pc.faceKeys === target.key) {
    return { ok: true, msg: `Yes! That is the ${describeKey(target.key)} piece. Well spotted!` };
  }
  return { ok: false, msg: `Close! That one is ${describeKey(pc.faceKeys)}. Have another look.` };
}

export default function PieceFinder({
  target,
  message,
  score,
  onHint,
  onNew,
}: {
  target: FinderTarget;
  message: string | null;
  score: number;
  onHint: () => void;
  onNew: () => void;
}) {
  const view = useView();
  const targetPos = useMemo(() => pieceAt(view, target.key), [view, target.key]);
  const layerName = targetPos.y === 1 ? 'top' : targetPos.y === -1 ? 'bottom' : 'middle';

  return (
    <div className="finder glass">
      <div className="finder-head">
        <span className="finder-badge"><span className="btn-icon">🔍</span> Find the piece</span>
        <span className="finder-score">{score} found</span>
      </div>
      <p className="finder-prompt">
        Can you find the <b>{describeKey(target.key)}</b> piece? Click it on the cube.
        <span className="finder-hint"> It is on the {layerName} row.</span>
      </p>
      {message && <p className="finder-msg">{message}</p>}
      <div className="finder-actions">
        <button className="ghost-btn" onClick={onHint}>Show me</button>
        <button className="ghost-btn" onClick={onNew}>Another one</button>
      </div>
    </div>
  );
}
