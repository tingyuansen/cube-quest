// ---------------------------------------------------------------------------
// Search helpers for the coach: goal-directed BFS over cube states.
// ---------------------------------------------------------------------------
import { ALL_MOVES, applyMove, stateHash } from './engine';
import type { Vec3 } from './engine';

export interface SearchOptions {
  moveSet?: string[];
  maxDepth?: number;
  nodeCap?: number;
  /** avoid applying the same face twice in a row */
  noRepeatFace?: boolean;
}

export interface SearchResult {
  moves: string[];
  nodes: number;
}

/**
 * Breadth-first search from `state` for the shortest sequence reaching `goal`.
 * Returns the move sequence, or null if not found within limits.
 */
export function bfs(
  state: Uint8Array,
  goal: (t: Uint8Array) => boolean,
  opts: SearchOptions = {},
): SearchResult | null {
  const moveSet = opts.moveSet ?? ALL_MOVES;
  const maxDepth = opts.maxDepth ?? 7;
  const nodeCap = opts.nodeCap ?? 250_000;
  const noRepeatFace = opts.noRepeatFace ?? true;

  if (goal(state)) return { moves: [], nodes: 0 };

  let frontier: Uint8Array[] = [state];
  const parent = new Map<string, { prev: string; move: string }>();
  const seen = new Set<string>([stateHash(state)]);
  let nodes = 0;
  let goalKey: string | null = null;

  for (let depth = 0; depth < maxDepth; depth++) {
    const next: Uint8Array[] = [];
    for (const st of frontier) {
      const prevMove = depth > 0 ? parent.get(stateHash(st))!.move : null;
      for (const m of moveSet) {
        if (noRepeatFace && prevMove && m[0] === prevMove[0]) continue;
        const t = applyMove(st, m);
        const key = stateHash(t);
        if (seen.has(key)) continue;
        seen.add(key);
        nodes++;
        if (nodes > nodeCap) return null;
        parent.set(key, { prev: stateHash(st), move: m });
        if (goal(t)) {
          goalKey = key;
          break;
        }
        next.push(t);
      }
      if (goalKey) break;
    }
    if (goalKey) break;
    frontier = next;
  }

  if (!goalKey) return null;
  const moves: string[] = [];
  let key = goalKey;
  while (key !== stateHash(state)) {
    const p = parent.get(key)!;
    moves.unshift(p.move);
    key = p.prev;
  }
  return { moves, nodes };
}

export type Vec = Vec3;

/** All 20 piece positions (8 corners + 12 edges). */
export const ALL_PIECE_POSITIONS: Vec3[] = [
  { x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: -1 }, { x: -1, y: 1, z: -1 },
  { x: 1, y: -1, z: 1 }, { x: -1, y: -1, z: 1 }, { x: 1, y: -1, z: -1 }, { x: -1, y: -1, z: -1 },
  { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: -1 }, { x: -1, y: 1, z: 0 },
  { x: 0, y: -1, z: 1 }, { x: 1, y: -1, z: 0 }, { x: 0, y: -1, z: -1 }, { x: -1, y: -1, z: 0 },
  { x: 1, y: 0, z: 1 }, { x: -1, y: 0, z: 1 }, { x: 1, y: 0, z: -1 }, { x: -1, y: 0, z: -1 },
];
