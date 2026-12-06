/* Shows how full an activity is. Text carries the meaning; colour only reinforces it. */
export default function SpotsMeter({ capacity, filled, label }) {
  const left = Math.max(capacity - filled, 0);
  const pct = Math.min(Math.round((filled / capacity) * 100), 100);
  const tone = left === 0 ? 'full' : left / capacity <= 0.25 ? 'low' : 'ok';
  const text = left === 0 ? 'Full' : `${left} of ${capacity} spots left`;

  return (
    <div className="spots">
      <div className="spots-text">
        <span className={`spots-label spots-${tone}`}>{text}</span>
      </div>
      <div
        className="progress spots-track"
        role="progressbar"
        aria-label={label || 'Spots filled'}
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={filled}
        aria-valuetext={`${filled} of ${capacity} spots filled`}
      >
        <div className={`progress-bar spots-bar spots-bar-${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
