import { describe, expect, it } from 'vitest';
import { updateViewer, getViewerState, faceWord, translateToViewer, describeMoveViewer } from './viewer';

describe('viewer orientation', () => {
  it('default camera: front is F, right is R', () => {
    // camera at front-right-top, like the app default
    updateViewer({ x: 4.6, y: 4.2, z: 4.8 }, { x: 0.72, y: 0, z: -0.69 }, { x: 0, y: 1, z: 0 });
    const v = getViewerState();
    expect(v.front).toBe('F');
    expect(v.right).toBe('R');
    expect(v.top).toBe('U');
  });

  it('camera behind the cube: front becomes B', () => {
    updateViewer({ x: -4.6, y: 4.2, z: -4.8 }, { x: -0.72, y: 0, z: 0.69 }, { x: 0, y: 1, z: 0 });
    const v = getViewerState();
    expect(v.front).toBe('B');
    expect(faceWord('F')).toBe('back');
  });

  it('camera on the right side: front becomes R', () => {
    updateViewer({ x: 6, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    const v = getViewerState();
    expect(v.front).toBe('R');
    expect(faceWord('F')).toBe('left');
  });

  it('translateToViewer remaps face words to the current view', () => {
    updateViewer({ x: -4.6, y: 4.2, z: -4.8 }, { x: -0.72, y: 0, z: 0.69 }, { x: 0, y: 1, z: 0 });
    // "front" (F) is now at the back
    expect(translateToViewer('Turn the front face twice.')).toBe('Turn the back face twice.');
    expect(translateToViewer('Park the edge at the front-left.')).toBe('Park the edge at the back-right.');
  });

  it('describeMoveViewer uses viewer words', () => {
    updateViewer({ x: -4.6, y: 4.2, z: -4.8 }, { x: -0.72, y: 0, z: 0.69 }, { x: 0, y: 1, z: 0 });
    expect(describeMoveViewer('F')).toBe('turn the back face clockwise');
    expect(describeMoveViewer('U')).toBe('turn the top face clockwise');
  });
});
