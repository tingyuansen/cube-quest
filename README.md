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

## Install it as an app

It is a PWA, so it installs on a Mac and on Android with a real icon, its own
window and no browser chrome, and it keeps working with no internet at all.
There is no store, no account and nothing to pay.

| Where | How |
| --- | --- |
| **Mac** | Open the page in Chrome or Edge → the **install icon** in the address bar (or ⋮ → *Cast, save and share* → *Install page as app*). Safari 17+: *File → Add to Dock*. |
| **Android** | Open in Chrome → **Install app** in the ⋮ menu, or the *Add to home screen* prompt. |
| **iPhone/iPad** | Safari → Share → *Add to Home Screen*. |

Everything is precached on first visit (~1.3 MB, mostly three.js), so after that
it launches offline. Updates download in the background and are picked up the
next time it is opened — never as a reload dropped on a child mid-solve.

App icons are generated, not hand-drawn binaries: `npm run icons` redraws them
from `scripts/make-icons.py`, including the Android maskable variant that keeps
the cube inside the safe area launchers crop to.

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
| `npm test` | Vitest: engine conventions, coach algorithms, coach stability, UI-logic guards |
| `npm run typecheck` | TypeScript, strict, no emit |
| `npm run build` | Type-check, then a production bundle plus the service worker, in `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run icons` | Redraw the app icons from `scripts/make-icons.py` |

`dist/` is built with relative asset paths, so it can be served from any
directory — no domain-root assumption. That is what lets the same build work at
`/cube-quest/` on GitHub Pages, from a folder on disk, or inside a native
wrapper later.

## What is where

```
index.html            page shell, icons, iOS standalone tags
vite.config.ts        build, chunking, PWA manifest and precache rules
public/               generated app icons (see scripts/make-icons.py)
scripts/make-icons.py draws the icons; run with `npm run icons`

src/
  main.tsx            mounts the app, registers the service worker
  App.tsx             layout, keyboard handling, the piece-finder game
  store.ts            all app state (zustand) and localStorage persistence
  styles.css          the whole stylesheet; media queries live at the bottom
  viewer.ts           which physical face counts as "front" right now
  viewControls.ts     camera rotation from the ⟲ ⟳ buttons
  turnQueue.ts        plays queued turns one at a time
  dragPick.ts         turns a drag gesture into a move
  fit.ts              scales the cube to fit the viewport
  nextTurn.ts         the single source of "what to do next"
  validate.ts         is a hand-entered cube legal and solvable?
  components/         Cube3D, CoachPanel, MovePad, LessonPanel,
                      NextTurnBadge, CubeInput, PieceFinder, DemoMode
  lib/cube/           the solving brain — see below
```

## Features

- **Playable 3D cube** — drag a row to turn it, drag the dark background to spin
  the view.
- **Nine steps, one idea each** — *The flower · Turn it over · White cross ·
  White corners · Middle row · Yellow plus · Match the sides · Corners home ·
  Last twists*. They are listed as **Your quest** and tick off as you clear them.
- **Gentle coach** — watches your turns, cheers when a step is finished, and
  nudges kindly when you wander off.
- **Graduated hints** — *Why?* (the idea) → *What now?* (what to do next) →
  *Show me* (the exact turn). *Show me* puts the next thing to do, and a **Do
  it** button that plays it, **on the cube itself** — so on a phone you never
  scroll away from the thing you are watching. It covers *Turn it over* too,
  which is a whole-cube rotation rather than a face turn.
- **Viewer-relative language** — the coach says "the front side", meaning the
  side you are actually looking at. Spin the cube and the words follow.
- **Watch me solve it** — the coach plays the whole solve, one turn at a time.
- **Find the piece** — click-to-find challenges that build piece recognition.
- **My own cube** — paint your real cube's stickers **directly onto the 3D cube**:
  pick a colour, tap stickers, and use *Go to a side* to swing the camera round
  (it also counts what is still unpainted on each side). The six centres are
  filled in and locked — on a real cube they never move, so they are your
  compass. Colour counts, piece uniqueness and both parities are all checked
  before coaching starts.
- **Works on a phone** — the layout follows the shape of the screen, including a
  phone held sideways, and *My own cube* goes full-screen there.
- **Move pad + keyboard** — every side turns either way, by click or by
  `U D F B R L` (hold Shift for the other way); `Space` plays the coach's next
  turn; `←` `→` spin the view. One press is always exactly **one quarter turn** —
  a plan containing `F2` is stepped as `F`, `F`, so what you see matches what you
  pressed.
- **Progress persistence** — cube state, hint level, and lesson progress survive
  reloads (localStorage).
- Dark, sleek, glass-panel UI with violet→cyan accents; respects
  `prefers-reduced-motion`.

## Controls

| Action | Input |
| --- | --- |
| Turn a side | drag that row on the cube, or the move pad |
| Turn it the other way | the `↺` button beside it, or Shift + the letter |
| Turns by key | `U` `D` `F` `B` `R` `L` — the side you can see, not a fixed face |
| Play the coach's turn | `Space`, **Show me the next turn**, or **Do it** on the cube |
| Spin the view | drag the dark background, `←` `→`, or the ⟲ ⟳ buttons |
| Hints | **Why?** · **What now?** · **Show me** |
| Paint a sticker | tap it on the cube; `1`–`6` pick a colour |
| Take a turn back | **↩ Go back** in the coach panel |
| Mix / restart | **Mix it up** (new scramble) · **Start over** (back to finished) |

## The solving brain

Everything lives in `src/lib/cube/`:

| File | Purpose |
| --- | --- |
| `engine.ts` | Pure 54-sticker cube state, WCA move conventions (verified against `cubejs`), rotations, piece readers. |
| `frame.ts` | View frames: the physical cube never rotates; a frame maps it to what you see. The `x2` flip composes the frame rather than turning anything. |
| `phases.ts` | The coach brain: stage/phase definitions, verified algorithms, and the step-by-step planner (`analyze`). |
| `search.ts` | BFS helpers used to generate verified insert/extraction tables. |

Nothing in `src/lib/cube/` imports React or touches the DOM, which is why the
coach can be driven headlessly in tests exactly as the app drives it.

### How solving works

*The flower* gathers the four white edges around the yellow centre on the
**bottom** of the view — each one is lifted to the top, where it can travel
anywhere, then dropped straight down. Side colours are ignored at this point; it
is purely a staging step (`daisySolved` only asks that all four bottom edge slots
hold a white edge, white outward).

*Turn it over* is an `x2` **frame** change, not a move: the cube itself is
untouched, only the way we look at it. That brings the finished flower to the
top, where *White cross* spins each petal over its matching centre and drops it
with a double turn. From there the white side is underneath and the classic
"white down, yellow up" beginner method runs unchanged.

All colour checks are **frame-aware**: they read centre colours from the current
view rather than hardcoding face→colour, so the same predicates work before and
after the flip.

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
itself, never revisits positions, wastes almost no turning, and stays under a
sane turn budget. Before these fixes that harness deadlocked on every scramble.

### Is it optimal?

Not in the absolute sense, and deliberately not. Any cube can be solved in 20
moves or fewer, but finding that solution means searching — there is nothing to
explain and nothing to learn. Layer-by-layer trades length for
understandability: solve one piece at a time, with tricks that put a piece where
it belongs and leave everything already finished alone. That costs roughly
**150 moves** (≈168 quarter turns), which is normal for the method.

What the coach *should* be is optimal **within** the method, and it is measured
rather than assumed:

- every plan is verified by simulation before it is offered, and among the plans
  that work, the **shortest wins**
- every plan is run through `simplifyMoves`, so glued-together setups and tricks
  never emit `U U'` or `R' R`
- `stability.test.ts` counts quarter turns spent on runs of one side that
  achieved nothing (four turns of a side is a full circle; three is one turn the
  wrong way) and holds it under 2% of the solve

That last check exists because it caught a real problem: `simplifyMoves` only
ever sees inside a single plan, so waste collected at the **seam** between two
plans, where nothing was looking. The daisy dropped an edge by turning a side
twice and then fetched the next edge by turning that same side again — three
turns where one would do. Nearly nine tenths of all wasted turning in a solve
came from that one seam. Planning the fetch and the drop as one phase cut waste
from 4.8% of the solve to 0.8%.

All algorithms are regression-tested (`coach.test.ts`):

- the Cross Maker `F R U R' U' F'` preserves the first two layers
- the Edge Spinner (Sune) cycles three top edges, fixing UF
- the Corner Swapper (Niklas) cycles three top corners, fixing URF
- the Drawer Trick inserts are classic 8-movers; the back-slot versions are the
  front ones mirrored (F↔B, R↔L) rather than `y2 … y2`, so no plan spins the
  whole cube mid-trick
- the whole-coach fuzz solves 40 random scrambles end-to-end, asserting that
  finished stages never regress

## Architecture notes

- **State** (`src/store.ts`, zustand): `physical` (an immutable `Uint8Array`),
  `frame`, `flipped`, the `completed` stage set, move `history`, `hintLevel`,
  `earnedSolve` (only a solve you worked for gets the fanfare) and the current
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
- **Coach pacing**: `analyze(view, flipped, completed, preferPhaseId)` returns
  the next suggestion; multi-turn suggestions are stepped through **one quarter
  turn at a time** via `pendingSeq`/`pendingIndex`, so the learner sees each turn
  land. Finished stages are latched in `completed` so the coach does not panic
  during the last step, which takes the lower layers apart on purpose — but a
  latch that leads to a dead end is dropped and the stage re-opened, so a learner
  who breaks something already finished still gets it repaired.
- **Viewer orientation** (`src/viewer.ts`): the camera decides which physical
  face counts as "front", and every instruction is translated through it, so
  `U D F B R L` and the coach's words always mean the side you can actually see.
- **One source for the next turn** (`src/nextTurn.ts`): the coach panel, the
  move pad and the badge on the cube all read from `useNextTurn`. They used to
  each work it out, which is how the badge and the highlighted button could
  disagree. Its pure half, `nextTurnOf`, is what the tests drive.
- **Fitting the cube** (`src/fit.ts`): a perspective camera's field of view is
  vertical, so a tall narrow screen shows far less width than height. The cube
  is scaled to whichever axis is tighter, and drag hits are un-scaled before
  they are snapped to a cubie.

## Tests

`npm test` — 63 across 10 files. The ones worth knowing about:

| File | What it protects |
| --- | --- |
| `engine.test.ts` | Move conventions, checked against the independent `cubejs` implementation. |
| `coach.test.ts` | Each algorithm does what it claims and preserves what it should. |
| `stability.test.ts` | Drives the coach the way the app does — one turn at a time — and asserts it always finishes, never undoes itself, never revisits a position, and wastes almost no turning. |
| `nextTurn.test.ts` | The learner is never left without an instruction on screen. |
| `simplify.test.ts` | Cancelling turns never changes what a sequence does to the cube. |
| `fit.test.ts` | The cube fits the viewport, and a drag still picks the same move once it is scaled. |
| `validate.test.ts` | A hand-entered cube is accepted only if it is genuinely solvable. |
| `gen-inserts.test.ts` | Regenerates the corner-insert table by search, so the hardcoded one stays honest. |
