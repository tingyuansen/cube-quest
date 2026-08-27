// ---------------------------------------------------------------------------
// The 3D cube: renders the view state, supports drag-to-turn with a 90° layer
// animation, camera orbit, and click-to-identify (piece finder).
//
// Animation model: every turn rotates the cubie GROUPS of the moving layer
// around the cube axis (like a real hand turning a row), never the stickers.
// ---------------------------------------------------------------------------
import { useMemo, useRef, useState, useCallback, useEffect, useLayoutEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { faceletsOfCached, FACE_COLOR, FACES } from '../lib/cube/engine';
import type { Vec3 } from '../lib/cube/engine';
import { facesAt } from '../lib/cube/phases';
import { useCubeStore } from '../store';
import { registerTurnHandler } from '../turnQueue';
import { registerOrbitControls } from '../viewControls';
import { pickMoveFromDrag, dragContextFromCamera } from '../dragPick';
import { updateViewer } from '../viewer';
import { fitScale, unscaleHit, FIT_DISTANCE } from '../fit';

const COLOR_HEX: Record<string, string> = {
  white: '#f4f6f8',
  yellow: '#ffd02f',
  green: '#27c26b',
  blue: '#2a7fff',
  red: '#f03e3e',
  orange: '#ff8c2e',
};

const ROTATION_MOVES = new Set(['x2', 'y2', 'y', "y'"]);

/** Sentinel colour index for a sticker the user has not painted yet. It sits
 * outside the 0-5 range the engine uses, so it can only ever come from the
 * cube-input preview — never from a real cube state. */
export const UNPAINTED = 6;
const UNPAINTED_HEX = '#43435e';

/** move -> { axis, dir } where the layer rotates by dir * 90° about `axis`. */
const MOVE_AXIS: Record<string, { axis: 'x' | 'y' | 'z'; dir: 1 | -1; double: boolean }> = {
  U: { axis: 'y', dir: -1, double: false }, U2: { axis: 'y', dir: -1, double: true },
  "U'": { axis: 'y', dir: 1, double: false },
  D: { axis: 'y', dir: 1, double: false }, D2: { axis: 'y', dir: 1, double: true },
  "D'": { axis: 'y', dir: -1, double: false },
  R: { axis: 'x', dir: -1, double: false }, R2: { axis: 'x', dir: -1, double: true },
  "R'": { axis: 'x', dir: 1, double: false },
  L: { axis: 'x', dir: 1, double: false }, L2: { axis: 'x', dir: 1, double: true },
  "L'": { axis: 'x', dir: -1, double: false },
  F: { axis: 'z', dir: -1, double: false }, F2: { axis: 'z', dir: -1, double: true },
  "F'": { axis: 'z', dir: 1, double: false },
  B: { axis: 'z', dir: 1, double: false }, B2: { axis: 'z', dir: 1, double: true },
  "B'": { axis: 'z', dir: -1, double: false },
};

/** the slice plane of a move: which coordinate is fixed (e.g. U -> y=1) */
function moveSlice(move: string): { axis: 'x' | 'y' | 'z'; coord: 1 | -1 } | null {
  const info = MOVE_AXIS[move];
  if (!info) return null;
  // U/D turn the top/bottom; R/L the right/left; F/B the front/back
  const face = move[0];
  const coord: 1 | -1 = face === 'U' || face === 'R' || face === 'F' ? 1 : -1;
  return { axis: info.axis, coord };
}

const CUBIE_POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++)
      if (!(x === 0 && y === 0 && z === 0)) CUBIE_POSITIONS.push({ x, y, z });

const posKey = (p: Vec3) => `${p.x},${p.y},${p.z}`;

/** Camera start position, at |CAMERA_START| = FIT_DISTANCE from the origin. */
const CAMERA_START: [number, number, number] = (() => {
  const v: [number, number, number] = [5.4, 4.6, 5.6];
  const len = Math.hypot(...v);
  return [
    (v[0] / len) * FIT_DISTANCE,
    (v[1] / len) * FIT_DISTANCE,
    (v[2] / len) * FIT_DISTANCE,
  ];
})();

/** Where to put the camera to look at each face head-on. Angles are three's
 * orbit spherical coords: azimuth measured from +Z toward +X, polar from +Y.
 * Side faces are tilted down slightly and top/bottom tilted toward the front,
 * so a neighbouring face always peeks in and the orientation stays obvious. */
const FACE_VIEW: Record<string, { azimuth: number; polar: number }> = {
  F: { azimuth: 0, polar: Math.PI * 0.41 },
  B: { azimuth: Math.PI, polar: Math.PI * 0.41 },
  R: { azimuth: Math.PI / 2, polar: Math.PI * 0.41 },
  L: { azimuth: -Math.PI / 2, polar: Math.PI * 0.41 },
  U: { azimuth: 0, polar: Math.PI * 0.11 },
  D: { azimuth: 0, polar: Math.PI * 0.89 },
};

type OrbitHandle = { update: () => void };

function useFitScale(fov: number): number {
  const size = useThree((s) => s.size);
  return useMemo(() => fitScale(size.width, size.height, fov), [size.width, size.height, fov]);
}

type CubieColors = Partial<Record<string, string>>;

/** Which sticker a pointer landed on: the cubie's home position and its face. */
export interface StickerGrab {
  pos: Vec3;
  face: string;
}

function cubieColors(view: Uint8Array, p: Vec3): CubieColors {
  const faces = facesAt(p);
  const fids = faceletsOfCached(p);
  const out: CubieColors = {};
  faces.forEach((f, i) => {
    const colorIdx = view[fids[i]];
    out[f] =
      colorIdx === UNPAINTED
        ? UNPAINTED_HEX
        : COLOR_HEX[FACE_COLOR[FACES[colorIdx]]] ?? UNPAINTED_HEX;
  });
  return out;
}

function Cubie({
  pos,
  colors,
  groupRef,
  onDragStart,
  paintable,
}: {
  pos: Vec3;
  colors: CubieColors;
  groupRef: (el: THREE.Group | null) => void;
  onDragStart: (hit: THREE.Vector3, sx: number, sy: number, grab: StickerGrab | null) => void;
  /** paint mode: stickers highlight on hover and take a paint cursor */
  paintable: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [hoverFace, setHoverFace] = useState<string | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      const ev = e as unknown as { point: THREE.Vector3; object?: THREE.Object3D };
      // sticker meshes carry their face in userData; the black plastic body
      // carries none, so grabbing an edge/corner bevel paints nothing
      const face = ev.object?.userData?.face as string | undefined;
      onDragStart(ev.point.clone(), e.clientX, e.clientY, face ? { pos, face } : null);
    },
    [onDragStart, pos],
  );

  const sticker = (face: string) => {
    const color = colors[face];
    if (!color) return null;
    let position: [number, number, number];
    let rotation: [number, number, number];
    switch (face) {
      case 'R': position = [0.52, 0, 0]; rotation = [0, Math.PI / 2, 0]; break;
      case 'L': position = [-0.52, 0, 0]; rotation = [0, -Math.PI / 2, 0]; break;
      case 'U': position = [0, 0.52, 0]; rotation = [-Math.PI / 2, 0, 0]; break;
      case 'D': position = [0, -0.52, 0]; rotation = [Math.PI / 2, 0, 0]; break;
      case 'F': position = [0, 0, 0.52]; rotation = [0, 0, 0]; break;
      default: position = [0, 0, -0.52]; rotation = [0, Math.PI, 0]; break;
    }
    const lit = paintable && hoverFace === face;
    return (
      <mesh
        key={face}
        position={position}
        rotation={rotation}
        userData={{ face }}
        onPointerOver={
          paintable
            ? (e) => {
                e.stopPropagation();
                setHoverFace(face);
                document.body.style.cursor = 'crosshair';
              }
            : undefined
        }
        onPointerOut={paintable ? () => setHoverFace(null) : undefined}
      >
        <planeGeometry args={[0.84, 0.84]} />
        <meshStandardMaterial
          color={color}
          roughness={0.32}
          metalness={0.02}
          emissive={lit ? '#ffffff' : '#000000'}
          emissiveIntensity={lit ? 0.35 : 0}
        />
      </mesh>
    );
  };

  return (
    <group
      ref={groupRef}
      position={[pos.x, pos.y, pos.z]}
      onPointerDown={onPointerDown}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        if (!paintable) document.body.style.cursor = 'grab';
      }}
      onPointerOut={() => {
        setHovered(false);
        setHoverFace(null);
        document.body.style.cursor = 'default';
      }}
    >
      <RoundedBox args={[0.94, 0.94, 0.94]} radius={0.07} smoothness={3} castShadow>
        <meshStandardMaterial color={hovered ? '#2a2a42' : '#16161f'} roughness={0.7} metalness={0.12} />
      </RoundedBox>
      {Object.keys(colors).map(sticker)}
    </group>
  );
}

function Scene({
  view,
  highlightPos,
  onCubieClick,
  onStickerClick,
  viewFace,
  interactive,
}: {
  view: Uint8Array;
  highlightPos: Vec3 | null;
  onCubieClick: (p: Vec3) => void;
  /** paint mode: called with the facelet index of the sticker that was clicked */
  onStickerClick?: (faceletId: number) => void;
  /** swing the camera round to look at this face head-on */
  viewFace?: string | null;
  /** false for the read-only preview canvas in the cube-input modal: it must
   * not register a turn handler, steal the orbit-control registration, or
   * overwrite the viewer orientation the coach's wording depends on. */
  interactive: boolean;
}) {
  const applyMove = useCubeStore((s) => s.applyMove);
  const requestMove = useCubeStore((s) => s.requestMove);
  const groupRegistry = useRef<Map<string, THREE.Group>>(new Map());
  const basePositions = useRef<Map<string, THREE.Vector3>>(new Map());
  const animRef = useRef<{
    move: string;
    axis: 'x' | 'y' | 'z';
    dir: 1 | -1;
    total: number;
    elapsed: number;
    layerKeys: Set<string>;
  } | null>(null);
  const doneRef = useRef<(() => void) | null>(null);
  const watchdogRef = useRef<number | null>(null);
  // layers left sitting at their finished angle, waiting for the new colours to
  // be painted before they snap back to home (see the reset effect below)
  const pendingResetRef = useRef<Set<string> | null>(null);
  const waitingFramesRef = useRef(0);
  const dragRef = useRef<{
    sx: number;
    sy: number;
    hit: THREE.Vector3;
    grab: StickerGrab | null;
  } | null>(null);
  const [animating, setAnimating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [slice, setSlice] = useState<{ axis: 'x' | 'y' | 'z'; coord: 1 | -1 } | null>(null);
  const { camera } = useThree();
  const scale = useFitScale((camera as THREE.PerspectiveCamera).fov);
  const orbitRef = useRef<OrbitHandle | null>(null);
  // the OrbitControls ref lands after the first effect pass, so the initial
  // viewFace would otherwise be dropped; this re-runs the swing once they exist
  const [controlsReady, setControlsReady] = useState(false);

  // Place the camera on the sphere, then let the orbit controls re-derive
  // their internal state from it — update() reads camera.position back in, so
  // the new angle sticks instead of being overwritten on the next frame.
  useEffect(() => {
    const target = viewFace ? FACE_VIEW[viewFace] : null;
    const controls = orbitRef.current;
    if (!target) return;
    const r = camera.position.length() || FIT_DISTANCE;
    const sinPolar = Math.sin(target.polar);
    camera.position.set(
      r * sinPolar * Math.sin(target.azimuth),
      r * Math.cos(target.polar),
      r * sinPolar * Math.cos(target.azimuth),
    );
    camera.lookAt(0, 0, 0);
    controls?.update();
  }, [viewFace, controlsReady, camera]);

  const colors = useMemo(() => {
    const map = new Map<string, CubieColors>();
    for (const p of CUBIE_POSITIONS) map.set(posKey(p), cubieColors(view, p));
    return map;
  }, [view]);

  const registerGroup = useCallback((key: string) => (el: THREE.Group | null) => {
    if (el) {
      groupRegistry.current.set(key, el);
      // remember the cubie's home position (in the cube group's space)
      const [x, y, z] = key.split(',').map(Number);
      if (!basePositions.current.has(key)) basePositions.current.set(key, new THREE.Vector3(x, y, z));
    } else {
      groupRegistry.current.delete(key);
      basePositions.current.delete(key);
    }
  }, []);

  const collectLayerKeys = useCallback((move: string): Set<string> | null => {
    if (ROTATION_MOVES.has(move)) {
      const all = new Set<string>();
      for (const p of CUBIE_POSITIONS) all.add(posKey(p));
      return all;
    }
    // animate ONLY the layer the move actually turns (e.g. U -> y=1,
    // D -> y=-1, R -> x=1, F -> z=1). Collecting both outer layers would
    // make two rows move at once.
    const slice = moveSlice(move);
    if (!slice) return null;
    const keys = new Set<string>();
    for (const p of CUBIE_POSITIONS) {
      const coord = slice.axis === 'x' ? p.x : slice.axis === 'y' ? p.y : p.z;
      if (coord === slice.coord) keys.add(posKey(p));
    }
    return keys;
  }, []);

  // the turn queue: animate the layer groups, then commit to the store
  useEffect(() => {
    if (!interactive) return;
    const unregister = registerTurnHandler((move, done) => {
      const layerKeys = collectLayerKeys(move);
      if (!layerKeys) {
        applyMove(move);
        done();
        return;
      }
      let axis: 'x' | 'y' | 'z' = 'y';
      let dir: 1 | -1 = 1;
      let total = Math.PI / 2;
      if (ROTATION_MOVES.has(move)) {
        if (move === 'x2' || move === 'y2') total = Math.PI;
        if (move === 'x2') axis = 'x';
        if (move === 'y2' || move === 'y') axis = 'y';
        if (move === 'y') dir = 1;
        if (move === "y'") {
          axis = 'y';
          dir = -1;
        }
      } else {
        const info = MOVE_AXIS[move];
        axis = info.axis;
        dir = info.dir;
        total = info.double ? Math.PI : Math.PI / 2;
      }
      doneRef.current = done;
      animRef.current = { move, axis, dir, total, elapsed: 0, layerKeys };
      // Watchdog. The turn is finished by the render loop, and a render loop
      // can stop: a backgrounded tab throttles it to nothing, and a lost WebGL
      // context stops it for good. Without this the queue would wait for a
      // frame that never comes and the cube would simply stop responding —
      // so if the animation has not landed in a couple of seconds, apply the
      // move anyway. Correct state matters more than a pretty transition.
      if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
      watchdogRef.current = window.setTimeout(() => {
        watchdogRef.current = null;
        if (!animRef.current || animRef.current.move !== move) return;
        animRef.current = null;
        pendingResetRef.current = null;
        for (const key of layerKeys) {
          const group = groupRegistry.current.get(key);
          const base = basePositions.current.get(key);
          if (!group || !base) continue;
          group.position.copy(base);
          group.quaternion.identity();
        }
        setSlice(null);
        setAnimating(false);
        const pending = doneRef.current;
        doneRef.current = null;
        applyMove(move);
        pending?.();
      }, 2000);
      setSlice(moveSlice(move));
      setAnimating(true);
    });
    return () => {
      unregister();
      if (watchdogRef.current !== null) {
        window.clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
    };
  }, [applyMove, collectLayerKeys, interactive]);

  // drag gesture: pointer down on a cubie, pointer up ANYWHERE on the window
  const paintMode = !!onStickerClick;

  const onDragStart = useCallback(
    (hit: THREE.Vector3, sx: number, sy: number, grab: StickerGrab | null) => {
      // without a window pointerup listener, starting a drag here would latch
      // `dragging` on and freeze the orbit controls
      if (!interactive && !paintMode) return;
      dragRef.current = { sx, sy, hit, grab };
      // paint mode never turns layers, so the orbit controls stay live
      if (interactive) setDragging(true);
    },
    [interactive, paintMode],
  );

  useEffect(() => {
    if (!interactive && !paintMode) return;
    const onPointerUp = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setDragging(false);
      if (!d) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      const moved = Math.hypot(dx, dy) >= 10;
      if (paintMode) {
        // a click paints the sticker; a drag was the user orbiting the cube
        if (!moved && d.grab) {
          const faces = facesAt(d.grab.pos);
          const fids = faceletsOfCached(d.grab.pos);
          const i = faces.indexOf(d.grab.face);
          if (i >= 0) onStickerClick!(fids[i]);
        }
        return;
      }
      // the raycast hit is in world space; the cube group may be scaled down to
      // fit a narrow viewport, so undo that before snapping to cubie coords
      const hit = unscaleHit(d.hit, scale);
      if (!moved) {
        const px = Math.round(hit.x);
        const py = Math.round(hit.y);
        const pz = Math.round(hit.z);
        if (!(px === 0 && py === 0 && pz === 0)) onCubieClick({ x: px, y: py, z: pz });
        return;
      }
      const ctx = dragContextFromCamera(camera);
      const move = pickMoveFromDrag(hit, dx, dy, ctx);
      if (move) requestMove(move);
    };
    const cancel = () => {
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, [camera, onCubieClick, onStickerClick, requestMove, interactive, paintMode, scale]);

  // keep the viewer-orientation mapping in sync with the camera
  useFrame(() => {
    if (!interactive) return;
    const cam = camera as THREE.PerspectiveCamera;
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    updateViewer(
      { x: cam.position.x, y: cam.position.y, z: cam.position.z },
      { x: right.x, y: right.y, z: right.z },
      { x: up.x, y: up.y, z: up.z },
    );
  });

  const snapHome = useCallback(() => {
    const keys = pendingResetRef.current;
    if (!keys) return;
    pendingResetRef.current = null;
    waitingFramesRef.current = 0;
    for (const key of keys) {
      const group = groupRegistry.current.get(key);
      const base = basePositions.current.get(key);
      if (!group || !base) continue;
      group.position.copy(base);
      group.quaternion.identity();
    }
  }, []);

  // animate the pending turn: orbit the layer's cubies around the cube axis
  useFrame((_, dt) => {
    const a = animRef.current;
    if (!a) {
      // Safety net: normally the layer is snapped home the moment the new
      // colours are committed. If the store ignored the move, that never
      // happens — so rather than leave a layer sitting askew, put it back.
      if (pendingResetRef.current && ++waitingFramesRef.current > 3) snapHome();
      return;
    }
    a.elapsed += Math.min(dt, 0.05);
    const t = Math.min(1, a.elapsed / 0.3);
    const eased = 1 - Math.pow(1 - t, 3);
    const angle = a.dir * a.total * eased;
    const axisVec = new THREE.Vector3(a.axis === 'x' ? 1 : 0, a.axis === 'y' ? 1 : 0, a.axis === 'z' ? 1 : 0);
    const q = new THREE.Quaternion().setFromAxisAngle(axisVec, angle);
    for (const key of a.layerKeys) {
      const group = groupRegistry.current.get(key);
      const base = basePositions.current.get(key);
      if (!group || !base) continue;
      // orbit: rotate the home position around the cube axis, and orient the
      // cubie to match — this is exactly what a physical layer turn does
      group.position.copy(base).applyAxisAngle(axisVec, angle);
      group.quaternion.copy(q);
    }
    if (t >= 1) {
      // Land exactly on the final angle and LEAVE the layer there. Snapping the
      // cubies home in this frame is what caused the flicker: the store update
      // has not rendered yet, so the very next draw showed home positions still
      // wearing the old stickers — one frame of the pre-move cube. Held at the
      // final angle, the old stickers are already in their new places, so the
      // frame is indistinguishable from the finished turn.
      const settled = new THREE.Quaternion().setFromAxisAngle(axisVec, a.dir * a.total);
      for (const key of a.layerKeys) {
        const group = groupRegistry.current.get(key);
        const base = basePositions.current.get(key);
        if (!group || !base) continue;
        group.position.copy(base).applyAxisAngle(axisVec, a.dir * a.total);
        group.quaternion.copy(settled);
      }
      const move = a.move;
      animRef.current = null;
      if (watchdogRef.current !== null) {
        window.clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      pendingResetRef.current = a.layerKeys;
      waitingFramesRef.current = 0;
      setSlice(null);
      setAnimating(false);
      const done = doneRef.current;
      doneRef.current = null;
      applyMove(move);
      done?.();
    }
  });

  // Once the new colours are painted, put the cubies back to their home
  // transforms. useLayoutEffect runs after React commits but before the browser
  // paints, so the swap is never visible.
  useLayoutEffect(() => {
    snapHome();
  }, [view, snapHome]);

  // slice highlight while turning: a thin glowing slab on the moving layer
  const sliceBox = useMemo(() => {
    if (!slice) return null;
    const thickness = 0.06;
    let position: [number, number, number];
    let args: [number, number, number];
    if (slice.axis === 'y') {
      position = [0, slice.coord, 0];
      args = [3.05, thickness, 3.05];
    } else if (slice.axis === 'x') {
      position = [slice.coord, 0, 0];
      args = [thickness, 3.05, 3.05];
    } else {
      position = [0, 0, slice.coord];
      args = [3.05, 3.05, thickness];
    }
    return (
      <mesh position={position}>
        <boxGeometry args={args} />
        <meshBasicMaterial color="#8ab4ff" transparent opacity={0.12} />
      </mesh>
    );
  }, [slice]);

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[5, 8, 6]} intensity={1.3} castShadow />
      <directionalLight position={[-6, -2, -5]} intensity={0.3} color="#8ab4ff" />
      <pointLight position={[0, -5, 4]} intensity={0.2} color="#c792ea" />

      <group scale={scale}>
        {CUBIE_POSITIONS.map((p) => {
          const key = posKey(p);
          return (
            <Cubie
              key={key}
              pos={p}
              colors={colors.get(key) ?? {}}
              groupRef={registerGroup(key)}
              onDragStart={onDragStart}
              paintable={paintMode}
            />
          );
        })}
        {highlightPos && (
          <mesh position={[highlightPos.x, highlightPos.y, highlightPos.z]}>
            <boxGeometry args={[1.1, 1.1, 1.1]} />
            <meshBasicMaterial color="#00e5ff" transparent opacity={0.25} />
          </mesh>
        )}
        {sliceBox}
        {animating && !slice && (
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[3.02, 3.02, 3.02]} />
            <meshBasicMaterial color="#8ab4ff" transparent opacity={0.05} />
          </mesh>
        )}
      </group>

      <OrbitControls
        ref={(c) => {
          orbitRef.current = c as unknown as OrbitHandle | null;
          setControlsReady(!!c);
          if (interactive) {
            registerOrbitControls(c as unknown as Parameters<typeof registerOrbitControls>[0]);
          }
        }}
        enablePan={false}
        enableRotate={!dragging && !animating}
        minDistance={4.5}
        maxDistance={10}
        rotateSpeed={1.1}
        makeDefault
      />
    </>
  );
}

export default function Cube3D({
  view,
  highlightPos,
  onCubieClick,
  onStickerClick,
  viewFace,
  interactive = true,
}: {
  view: Uint8Array;
  highlightPos: Vec3 | null;
  onCubieClick: (p: Vec3) => void;
  /** supply to enter paint mode: click a sticker to get its facelet index */
  onStickerClick?: (faceletId: number) => void;
  /** swing the camera round to look at this face head-on */
  viewFace?: string | null;
  /** set false for a read-only preview (see Scene's `interactive`) */
  interactive?: boolean;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      // fov 40 at FIT_DISTANCE leaves comfortable margin around the cube's
      // corner-to-corner diagonal at any orbit angle; narrow viewports are
      // handled by scaling the cube (see src/fit.ts), not by moving the camera
      camera={{ position: CAMERA_START, fov: 40 }}
      gl={{ antialias: true }}
      fallback={
        <div className="webgl-fallback">
          <p>🧊</p>
          <p>3D rendering is unavailable in this browser — use the move buttons below instead.</p>
        </div>
      }
    >
      <Scene
        view={view}
        highlightPos={highlightPos}
        onCubieClick={onCubieClick}
        onStickerClick={onStickerClick}
        viewFace={viewFace}
        interactive={interactive}
      />
    </Canvas>
  );
}
