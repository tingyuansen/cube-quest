import { it } from 'vitest';
import { applyAlg, solvedState, readPiece } from './engine';
import { bfs } from './search';

const pos = (x: number, y: number, z: number) => ({ x, y, z });
const FACE_OF: Record<string, string> = { F: 'green', B: 'blue', R: 'red', L: 'orange' };

const SLOTS = {
  DFR: { slot: pos(1, -1, 1), park: pos(1, 1, 1), faces: ['R', 'F'] },
  DFL: { slot: pos(-1, -1, 1), park: pos(-1, 1, 1), faces: ['F', 'L'] },
  DBR: { slot: pos(1, -1, -1), park: pos(1, 1, -1), faces: ['B', 'R'] },
  DBL: { slot: pos(-1, -1, -1), park: pos(-1, 1, -1), faces: ['L', 'B'] },
};

function crossBase(): Uint8Array {
  return applyAlg(solvedState(), 'F2 R2 B2 L2');
}

const facesAt = (p: { x: number; y: number; z: number }): string[] => {
  const faces: string[] = [];
  for (const f of ['U', 'D', 'F', 'B', 'R', 'L']) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const q = (() => {
        switch (f) {
          case 'U': return [c - 1, 1, r - 1];
          case 'D': return [c - 1, -1, 1 - r];
          case 'F': return [1 - c, 1 - r, 1];
          case 'B': return [c - 1, 1 - r, -1];
          case 'R': return [1, 1 - r, 1 - c];
          case 'L': return [-1, 1 - r, c - 1];
          default: return [0, 0, 0];
        }
      })();
      if (q[0] === p.x && q[1] === p.y && q[2] === p.z) faces.push(f);
    }
  }
  return faces.sort((a, b) => ['U', 'D', 'F', 'B', 'R', 'L'].indexOf(a) - ['U', 'D', 'F', 'B', 'R', 'L'].indexOf(b));
};

const whiteFaceAt = (s: Uint8Array, p: { x: number; y: number; z: number }): string | null => {
  const pc = readPiece(s, p);
  const idx = pc.colors.indexOf('white');
  if (idx < 0) return null;
  return facesAt(p)[idx];
};

const crossIntact = (t: Uint8Array): boolean => {
  for (const p of [pos(0, -1, 1), pos(1, -1, 0), pos(0, -1, -1), pos(-1, -1, 0)]) {
    const pc = readPiece(t, p);
    if (!pc.colors.includes('white') || pc.colors[0] !== 'white') return false;
  }
  return true;
};

it('generate insert table', { timeout: 600000 }, () => {
  const results: Record<string, string> = {};
  for (const [slotName, info] of Object.entries(SLOTS)) {
    const cornerKey = ['white', ...info.faces.map((f) => FACE_OF[f])].sort().join('|');
    const base = crossBase();
    const slotMoves = ['U', "U'", 'U2', ...info.faces.flatMap((f) => [f, `${f}'`, `${f}2`])];
    const whiteFaces = facesAt(info.park);
    for (const whiteFace of whiteFaces) {
      // 1. build the case: corner at park with white on whiteFace, cross intact
      const caseState = (() => {
        const res = bfs(
          base,
          (t) => {
            const pc = readPiece(t, info.park);
            return pc.faceKeys === cornerKey && whiteFaceAt(t, info.park) === whiteFace && crossIntact(t);
          },
          { moveSet: slotMoves, maxDepth: 8, nodeCap: 2_500_000 },
        );
        if (!res) throw new Error(`cannot build case ${slotName}/${whiteFace}`);
        return applyAlg(base, res.moves.join(' '));
      })();
      // 2. find the insert: corner to slot white-on-D, cross intact
      const insert = bfs(
        caseState,
        (t) => {
          const pc = readPiece(t, info.slot);
          return pc.faceKeys === cornerKey && pc.colors[0] === 'white' && crossIntact(t);
        },
        { moveSet: slotMoves, maxDepth: 9, nodeCap: 3_000_000 },
      );
      if (!insert) {
        console.log(`NO INSERT for ${slotName} whiteOn${whiteFace}`);
        continue;
      }
      results[`${slotName}:whiteOn${whiteFace}`] = insert.moves.join(' ');
      console.log(`INSERT ${slotName} whiteOn${whiteFace}: ${insert.moves.join(' ')}`);
    }
  }
  console.log('TABLE:', JSON.stringify(results));
});
