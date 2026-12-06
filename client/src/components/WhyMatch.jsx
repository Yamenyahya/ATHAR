/* Explains a recommendation in plain language: percentage plus the reasons the engine found. */
export default function WhyMatch({ score, reasons, waitlist }) {
  return (
    <div className="why-match">
      <p className="why-score mb-1">
        <strong>{Math.round(score)}% match</strong>
        {waitlist && <span className="tag tag-skill ms-2">Waitlist</span>}
      </p>
      <ul className="why-list list-unstyled small mb-3">
        {reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}
