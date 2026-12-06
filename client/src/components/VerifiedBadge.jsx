import { CheckIcon } from './Icons.jsx';

export default function VerifiedBadge({ verified }) {
  if (verified) {
    return (
      <span className="badge-verified">
        <CheckIcon /> Verified NGO
      </span>
    );
  }
  return <span className="badge-pending">Verification pending</span>;
}
