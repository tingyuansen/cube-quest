import { describe, expect, it } from 'vitest';
import { fitScale, unscaleHit, CUBE_RADIUS, FIT_DISTANCE } from './fit';
import { pickMoveFromDrag, dragContextFromCamera } from './dragPick';

const FOV = 40;

describe('fitScale — keep the cube inside the viewport', () => {
  it('leaves a roomy landscape viewport alone', () => {
    expect(fitScale(1000, 700, FOV)).toBe(1);
  });

  it('shrinks a tall narrow (portrait phone) viewport', () => {
    const s = fitScale(375, 700, FOV);
    expect(s).toBeLessThan(1);
    expect(s).toBeGreaterThan(0);
  });

  it('actually makes the cube fit the narrow axis', () => {
    const [w, h] = [375, 700];
    const s = fitScale(w, h, FOV);
    const halfHeight = FIT_DISTANCE * Math.tan((FOV * Math.PI) / 360);
    const halfWidth = halfHeight * (w / h);
    // the scaled cube's reach must sit inside the tighter half-extent
    expect(CUBE_RADIUS * s).toBeLessThanOrEqual(Math.min(halfWidth, halfHeight) + 1e-9);
  });

  it('never returns a scale above 1, however wide the viewport', () => {
    expect(fitScale(4000, 400, FOV)).toBe(1);
  });

  it('survives a zero-sized viewport during layout', () => {
    expect(Number.isFinite(fitScale(0, 0, FOV))).toBe(true);
    expect(fitScale(0, 0, FOV)).toBeGreaterThan(0);
  });
});

describe('unscaleHit — a scaled cube still picks the right layer', () => {
  const ctx = dragContextFromCamera({ position: { x: 5.4, y: 4.6, z: 5.6 } } as never);

  it('recovers cubie coordinates from a scaled hit', () => {
    const p = unscaleHit({ x: 0.5, y: 0.5, z: 0.5 }, 0.5);
    expect(p).toEqual({ x: 1, y: 1, z: 1 });
  });

  it('picks the same move on a shrunken cube as on a full-size one', () => {
    const scale = fitScale(375, 700, FOV);
    for (const hit of [
      { x: 0, y: 1, z: 1 },
      { x: 1, y: 0, z: 1 },
      { x: 1, y: 1, z: 1 },
      { x: -1, y: 1, z: 0 },
    ]) {
      for (const [dx, dy] of [[30, 0], [-30, 0], [0, 25], [0, -25]] as const) {
        const full = pickMoveFromDrag(hit, dx, dy, ctx);
        const scaled = pickMoveFromDrag(
          unscaleHit({ x: hit.x * scale, y: hit.y * scale, z: hit.z * scale }, scale),
          dx,
          dy,
          ctx,
        );
        expect(scaled).toBe(full);
      }
    }
  });

  it('tolerates a scale of 0 instead of producing Infinity', () => {
    expect(unscaleHit({ x: 1, y: 1, z: 1 }, 0)).toEqual({ x: 1, y: 1, z: 1 });
  });
});
