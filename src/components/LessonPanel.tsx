import { useCubeStore } from '../store';
import { STAGE_ORDER } from '../lib/cube/phases';
import type { StageId } from '../lib/cube/phases';

const STAGE_SHORT: Record<StageId, string> = {
  daisy: 'The flower',
  flip: 'Turn it over',
  cross: 'White cross',
  corners: 'White corners',
  middle: 'Middle row',
  yellowCross: 'Yellow plus',
  yellowEdges: 'Match the sides',
  yellowCornersPos: 'Corners home',
  yellowCornersOrient: 'Last twists',
};

export default function LessonPanel() {
  const step = useCubeStore((s) => s.step);
  const completed = useCubeStore((s) => s.completed);
  const solved = useCubeStore((s) => s.solved);

  const currentIdx = step ? STAGE_ORDER.indexOf(step.stage) : -1;

  return (
    <div className="lesson-panel glass">
      <h3>Your quest</h3>
      <p className="lesson-sub">
        {STAGE_ORDER.length} little steps, one layer at a time. Tick them off as you go!
      </p>
      <ol className="stage-list">
        {STAGE_ORDER.map((id, i) => {
          // The flower and the flip are never recorded in `completed` — one is
          // a staging step and the other only changes the view — so they were
          // the two steps that could never be ticked off. Having walked past a
          // step is proof enough that it is done.
          const walkedPast = currentIdx >= 0 && i < currentIdx;
          const done = solved || walkedPast || completed.has(id);
          const active = !solved && i === currentIdx;
          return (
            <li
              key={id}
              className={`stage-item${done ? ' done' : ''}${active ? ' active' : ''}`}
            >
              <span className="stage-dot" />
              <span className="stage-name">{STAGE_SHORT[id]}</span>
              {done && <span className="stage-check">✓</span>}
              {active && <span className="stage-now">now</span>}
            </li>
          );
        })}
      </ol>
      <p className="lesson-tip">
        Tip: drag a row of the cube to turn it. Drag the dark background to spin it round
        and look at the back.
      </p>
    </div>
  );
}
