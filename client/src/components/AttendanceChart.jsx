/*
 * Probability distribution of how many volunteers will actually show up (from the Smart Fill model).
 * Bars at or above the number needed are dark (enough people); bars below are coral (short-staffed).
 */
export default function AttendanceChart({ distribution, capacity, probabilityOfEnough }) {
  const width = 640; const height = 220; const pad = { l: 36, r: 12, t: 12, b: 34 };
  const n = distribution.length;
  const max = Math.max(...distribution, 0.001);
  const bw = (width - pad.l - pad.r) / n;
  const x = (k) => pad.l + k * bw;
  const y = (p) => pad.t + (height - pad.t - pad.b) * (1 - p / max);
  const labelEvery = n > 24 ? 5 : n > 14 ? 2 : 1;

  return (
    <figure className="chart-figure mb-0">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="chart-svg"
        aria-label={`Chance of each possible turnout. ${Math.round(probabilityOfEnough * 100)} percent chance that at least ${capacity} volunteers turn up.`}>
        <line x1={pad.l} x2={width - pad.r} y1={height - pad.b} y2={height - pad.b} stroke="var(--ath-line)" />
        {distribution.map((p, k) => (
          <g key={k}>
            <rect x={x(k) + 1} y={y(p)} width={Math.max(bw - 2, 1)} height={height - pad.b - y(p)} rx="2" fill={k >= capacity ? 'var(--ath-plum)' : 'var(--ath-coral)'} opacity={p < 0.0005 ? 0.15 : 1} />
            {k % labelEvery === 0 && <text x={x(k) + bw / 2} y={height - pad.b + 16} textAnchor="middle" fontSize="11" fill="var(--ath-muted)">{k}</text>}
          </g>
        ))}
        <line x1={x(capacity)} x2={x(capacity)} y1={pad.t} y2={height - pad.b} stroke="var(--ath-ink)" strokeDasharray="4 3" />
        <text x={x(capacity) + 4} y={pad.t + 10} fontSize="11" fill="var(--ath-ink)">needed: {capacity}</text>
        <text x={pad.l - 6} y={pad.t + 10} fontSize="11" textAnchor="end" fill="var(--ath-muted)">{Math.round(max * 100)}%</text>
        <text x={(width + pad.l) / 2} y={height - 2} fontSize="11" textAnchor="middle" fill="var(--ath-muted)">number of volunteers who turn up</text>
      </svg>
      <figcaption className="small text-muted">Dark bars: enough volunteers ({Math.round(probabilityOfEnough * 100)}% chance). Coral bars: short-staffed.</figcaption>
    </figure>
  );
}
