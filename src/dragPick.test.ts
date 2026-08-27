import { describe, expect, it } from 'vitest';
import { pickMoveFromDrag, dragContextFromCamera } from './dragPick';

// camera at (4.6, 4.2, 4.8) looking at the origin, world up +y
const ctx = dragContextFromCamera({ position: { x: 4.6, y: 4.2, z: 4.8 } } as never);

describe('dragPick — grab a row and spin it, as if rotating the cube', () => {
  it('front-top edge dragged left spins the front face (F\')', () => {
    expect(pickMoveFromDrag({ x: 0, y: 1, z: 1 }, -30, 0, ctx)).toBe("F'");
  });

  it('front-top edge dragged right turns the top layer (U\')', () => {
    expect(pickMoveFromDrag({ x: 0, y: 1, z: 1 }, 30, 0, ctx)).toBe("U'");
  });

  it('front face centre dragged up spins the front face', () => {
    const move = pickMoveFromDrag({ x: 0, y: 0, z: 1 }, 0, -25, ctx);
    expect(move === 'F' || move === "F'").toBe(true);
  });

  it('right column of the front face dragged up turns the right face (R)', () => {
    expect(pickMoveFromDrag({ x: 1, y: 0, z: 1 }, 0, -25, ctx)).toBe('R');
  });

  it('top face centre dragged right turns the top layer', () => {
    const move = pickMoveFromDrag({ x: 0, y: 1, z: 0 }, 25, 0, ctx);
    expect(move === 'U' || move === "U'").toBe(true);
  });

  it('right face centre dragged up turns the right face', () => {
    const move = pickMoveFromDrag({ x: 1, y: 0, z: 0 }, 0, -25, ctx);
    expect(move === 'R' || move === "R'").toBe(true);
  });

  it('tiny drags are ignored', () => {
    expect(pickMoveFromDrag({ x: 0, y: 1, z: 1 }, 4, 0, ctx)).toBeNull();
  });

  it('diagonal drags still resolve to a sensible layer', () => {
    // grab the front-top-right corner, drag down-right diagonally
    const move = pickMoveFromDrag({ x: 1, y: 1, z: 1 }, 25, 20, ctx);
    expect(move).not.toBeNull();
  });
});
