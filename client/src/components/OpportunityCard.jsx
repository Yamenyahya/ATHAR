import { Link } from 'react-router-dom';
import { formatDate, formatDuration, formatTime } from '../utils/format.js';
import { CalendarIcon, ClockIcon, PinIcon } from './Icons.jsx';
import SpotsMeter from './SpotsMeter.jsx';
import VerifiedBadge from './VerifiedBadge.jsx';

/* One activity summary. Reused on Discover and My activities; `actions` lets the parent add buttons. */
export default function OpportunityCard({ opportunity: o, actions, children }) {
  return (
    <article className="card activity-card h-100" aria-labelledby={`title-${o.id}`}>
      <div className="card-body d-flex flex-column">
        <div className="d-flex flex-wrap gap-2 mb-2">
          <span className="tag tag-cause">{o.cause}</span>
          {o.urgent && <span className="tag tag-urgent">Urgent</span>}
          {o.requiredSkills?.length > 0 && <span className="tag tag-skill">Skill-based</span>}
          {o.smartFill && <span className="tag tag-smart">Smart Fill</span>}
        </div>
        <h3 id={`title-${o.id}`} className="h5 card-title">
          {o.title}
        </h3>
        <p className="small text-muted mb-3 d-flex flex-wrap align-items-center gap-2">
          <span>{o.organization.name}</span>
          <VerifiedBadge verified={o.organization.verified} />
        </p>
        <ul className="meta-list list-unstyled small mb-3">
          <li>
            <CalendarIcon /> {formatDate(o.startsAt)}, {formatTime(o.startsAt)}
          </li>
          <li>
            <ClockIcon /> {formatDuration(o.durationHours)}
          </li>
          <li>
            <PinIcon /> {o.mode === 'Online' ? 'Online' : `${o.venue}, ${o.city}`}
          </li>
        </ul>
        <div className="mt-auto">
          {children}
          <SpotsMeter capacity={o.capacity} filled={o.confirmedCount} label={`Spots filled for ${o.title}`} />
          <div className="d-flex flex-wrap gap-2 mt-3">
            <Link to={`/opportunities/${o.id}`} className="btn btn-primary btn-sm">
              View details
              <span className="visually-hidden">: {o.title}</span>
            </Link>
            {actions}
          </div>
        </div>
      </div>
    </article>
  );
}
