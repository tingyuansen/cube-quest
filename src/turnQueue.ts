// ---------------------------------------------------------------------------
// Turn queue: every move (drag, move pad, keyboard, coach, demo) is queued and
// executed one at a time through the 3D animation. The cube registers a
// handler that animates the move and calls done() when finished.
// ---------------------------------------------------------------------------

type TurnHandler = (move: string, done: () => void) => void;

const handlers = new Set<TurnHandler>();
const queue: string[] = [];
let active = false;

export function registerTurnHandler(h: TurnHandler): () => void {
  handlers.add(h);
  return () => handlers.delete(h);
}

export function enqueueMove(move: string): void {
  queue.push(move);
  pump();
}

export function enqueueMoves(moves: string[]): void {
  queue.push(...moves);
  pump();
}

export function queueLength(): number {
  return queue.length + (active ? 1 : 0);
}

/** true when a turn is currently animating or queued */
export function isBusy(): boolean {
  return active || queue.length > 0;
}

function pump(): void {
  if (active) return;
  const move = queue.shift();
  if (!move) return;
  active = true;
  let called = false;
  const done = () => {
    if (called) return;
    called = true;
    active = false;
    pump();
  };
  if (handlers.size === 0) {
    // no 3D scene mounted (e.g. tests) — consume immediately
    done();
    return;
  }
  // use the most recently registered handler (the mounted scene)
  let last: TurnHandler | undefined;
  for (const h of handlers) last = h;
  last!(move, done);
}
