# Cube Quest 🧊

**Nine little steps to a finished cube.**

### ▶ [Play it here](https://tingyuansen.github.io/cube-quest/)

An interactive web app that teaches the Rubik's Cube by **logic and intuition** —
not rote memorization. Drag the 3D cube, follow a gentle coach through the
Layer-by-Layer method, and learn *why* every trick works. Each of the nine
stages is a step of the quest, ticked off as you clear it.

**Written for young children (roughly ages 6–8).** Every instruction is in plain
words — "the flower", "the Drawer Trick", "spin the top" — and the cubing
world's own vocabulary is deliberately absent. The community's name for
`R U R' U'` is the "sexy move"; here it is **the Twister**. Likewise Sune is
the **Edge Spinner** and Niklas the **Corner Swapper**. Names live in
`ALG_NAMES` in `phases.ts`.

Every push to `main` runs the tests and, if they pass, deploys to the page
above (`.github/workflows/deploy.yml`).

## Quick start

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>. That's the whole setup — no API keys, no
services, no build step to run first.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 |
| `npm test` | Vitest: engine, coach, and algorithm regression tests |
| `npm run typecheck` | TypeScript, strict, no emit |
| `npm run build` | Type-check, then a production bundle in `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

`dist/` is built with relative asset paths, so it can be served from any
directory — no domain-root assumption.

## Features

- **Playable 3D cube** — drag a row to turn it, drag the background to orbit,
  click a piece to identify it.
- **Layer-by-Layer curriculum** — 9 stages (daisy → flip → white cross →
  corners → middle layer → yellow cross/edges/corners), each one a single idea.
- **Gentle coach** — watches your moves, praises stage completions, and nudges
  kindly when you explore off-path.
- **Graduated hints** — *Why?* (the idea) → *What now?* (what to do next) →
  *Show me* (the exact turn). *Show me* puts the turn, and a button that plays
  it, **on the cube itself** — so on a phone you never scroll away from the
  thing you are watching.
- **Viewer-relative language** — the coach says "the front face", meaning the
  face you are actually looking at. Spin the cube and the words follow.
- **Demo mode** — watch the coach solve the whole cube, one move at a time.
- **Piece finder** — click-to-find challenges that build piece recognition.
- **Cube input** — paint your real cube's stickers **directly onto the 3D cube**:
  pick a colour, click stickers, and jump between sides with the face rail (which
  also counts what's left on each). The six centres are pre-set and locked — on a
  real cube they never move, so they're your compass. The app validates colour
  counts, piece uniqueness, and both parities before coaching you.
- **Move pad + keyboard** — every face turns either way by click or by
  `U D F B R L` (hold Shift for a counter-clockwise turn); `Space` follows the
  coach; `←` `→` spin the view. One press is always exactly **one quarter turn**
  — plans containing `F2` are stepped as `F`, `F` so what you see matches what
  you pressed.
- **Progress persistence** — cube state, hint level, and lesson progress survive
  reloads (localStorage).
- Dark, sleek, glass-panel UI with violet→cyan accents; respects
  `prefers-reduced-motion`.

## Controls

| Action | Input |
| --- | --- |
| Turn a face | drag that row on the cube, or use the move pad |
| Turn it the other way | the `↺` button, or Shift + the letter |
| Face moves by key | `U` `D` `F` `B` `R` `L` — relative to the face you see |
| Follow the coach | `Space`, or "Show next move" |
| Spin the view | drag the background, `←` `→`, or the ⟲ ⟳ buttons |
| Hint depth | the Concept / Specific / Show me buttons |
| Paint a sticker (input) | click it on the cube; `1`–`6` pick a colour |
| Undo | `↩ Undo` in the coach panel |

## The solving brain

Everything lives in `src/lib/cube/`:

| File | Purpose |
| --- | --- |
| `engine.ts` | Pure 54-sticker cube state, WCA move conventions (verified against `cubejs`), rotations, piece readers. |
| `frame.ts` | View frames: the physical cube never rotates; a frame maps it to what you see. Algorithm sequences may contain rotations (x2, y2) which compose the frame. |
| `phases.ts` | The coach brain: stage/phase definitions, verified algorithms, and the step-by-step planner (`analyze`). |
| `search.ts` | BFS helpers used to generate verified insert/extraction tables. |

### How solving works

The fixed-orientation scheme builds the white cross and corners on the top
(`U`), flips the whole view with an `x2` frame change, then runs the classic
"white down, yellow up" beginner method. All colour checks are **frame-aware**:
they read the centre colours from the current view rather than hardcoding
face→colour, so the same predicates work before and after the flip.

### Why the coach does not go in circles

The coach's plans are multi-move, and each plan's promise ("this slot ends up
filled, and nothing already finished breaks") only holds once the **whole** plan
has run. Halfway through, the cube can genuinely look worse. Three things keep
that from turning into the coach undoing its own work:

- **Sub-goals are atomic.** Lining a piece up and putting it in are one phase,
  never two. Split apart, the "line it up" phase would see the insert move the
  piece away, declare itself unfinished, and turn it back — for ever. (The
  white-corner insert for a corner facing up is literally `U F2 R' F2 R`: it
  starts by un-parking the corner.)
- **One target at a time.** Each stage exposes only the first unsolved piece.
  Offering all four let a single turn change which piece looked most urgent, so
  the coach swapped targets, undid the turn, and swapped back.
- **The coach stays on the phase it started.** `analyze` takes the phase it was
  last working on and sticks with it while it is unfinished, so re-analyzing
  mid-plan cannot switch targets.

On top of that, plans are **verified before they are offered** (simulated
against their goal) and the **shortest** verified plan wins, and every plan is
run through `simplifyMoves` so glued-together setups and tricks never emit
`U U'` or `R' R`.

`stability.test.ts` drives the coach exactly the way the app does — one turn at
a time, re-analyzing after each — and asserts it always finishes, never undoes
itself, never revisits positions, and stays under a sane turn budget. Before
these fixes that harness deadlocked on every scramble.

All algorithms are regression-tested (`coach.test.ts`):

- yellow-cross `F R U R' U' F'` preserves the first two layers
- Sune cycles three U edges fixing UF
- Niklas cycles three U corners fixing URF
- middle inserts are classic 8-movers; the back-slot versions are the front
  ones mirrored (F↔B, R↔L) rather than `y2 … y2`, so no plan spins the whole
  cube mid-trick
- the whole-coach fuzz solves 40 random scrambles end-to-end, asserting that
  finished stages never regress

## Architecture notes

- **State** (`src/store.ts`, zustand): `physical` (an immutable `Uint8Array`),
  `frame`, `flipped`, the `completed` stage set, move `history`, and the current
  `CoachStep`, persisted to localStorage.
- **Turn queue** (`src/turnQueue.ts`): every move — drag, move pad, keyboard,
  coach, demo — is queued and played one at a time, so animations never
  overlap or drop moves. If no 3D scene is mounted, a fallback handler applies
  moves instantly rather than losing them.
- **Rendering** (`src/components/Cube3D.tsx`): renders the *view* state and
  animates a turn by orbiting the moving layer's cubie groups around the cube
  axis, committing the move to the store only when the animation lands. The
  layer is then **left at its final angle** until the new stickers are painted
  (`useLayoutEffect` on `view`) — snapping it home in the same frame showed one
  frame of the pre-move cube, which is what the flicker was. A watchdog applies
  the move anyway if the render loop stalls (backgrounded tab, lost WebGL
  context), so the turn queue can never deadlock. The
  cube-input preview mounts the same component with `interactive={false}`, so it
  never registers a turn handler or touches the viewer orientation.
- **Coach pacing**: `analyze(view, flipped, completed)` returns the next
  suggestion; multi-move suggestions are stepped through **one move at a time**
  via `pendingSeq`/`pendingIndex`, so the learner sees each turn land. Stages
  already finished are latched in `completed` and never re-analyzed.
- **Viewer orientation** (`src/viewer.ts`): the camera decides which physical
  face counts as "front", and every instruction is translated through it.
