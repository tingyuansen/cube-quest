import { useEffect, useRef, useState } from 'react';
import { useCubeStore } from '../store';
import { isBusy } from '../turnQueue';

/** Plays the coach's suggestions automatically, one move at a time. */
export default function DemoMode() {
  const [demo, setDemo] = useState(false);
  const demoRef = useRef(demo);
  demoRef.current = demo;
  const solved = useCubeStore((s) => s.solved);
  const doNext = useCubeStore((s) => s.doNext);

  useEffect(() => {
    if (!demo || solved) return;
    const t = setInterval(() => {
      const st = useCubeStore.getState();
      if (!demoRef.current || st.solved) {
        clearInterval(t);
        setDemo(false);
        return;
      }
      // wait for the current animation to finish before suggesting the next step
      if (isBusy()) return;
      const ok = st.doNext();
      if (!ok) {
        clearInterval(t);
        setDemo(false);
      }
    }, 400);
    return () => clearInterval(t);
  }, [demo, solved, doNext]);

  // the label keeps a fixed width: the coach panel already names the current
  // phase, and growing the button mid-run shoves the whole toolbar sideways
  return (
    <button
      className={`demo-btn${demo ? ' on' : ''}`}
      onClick={() => setDemo((d) => !d)}
      disabled={solved && !demo}
      aria-pressed={demo}
    >
      {demo ? '⏸ Stop watching' : '▶ Watch me solve it'}
    </button>
  );
}
