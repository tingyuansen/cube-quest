// ---------------------------------------------------------------------------
// Camera view controls: lets the UI rotate the orbit camera explicitly
// (buttons), independent of drag gestures on the cube.
// ---------------------------------------------------------------------------

type OrbitLike = {
  rotateLeft: (angle: number) => void;
  rotateUp: (angle: number) => void;
};

let controls: OrbitLike | null = null;

export function registerOrbitControls(c: OrbitLike | null): void {
  controls = c;
}

/** Rotate the view by yaw (around vertical, radians) and pitch (radians). */
export function rotateView(yaw: number, pitch = 0): void {
  if (!controls) return;
  controls.rotateLeft(yaw);
  if (pitch !== 0) controls.rotateUp(pitch);
}
