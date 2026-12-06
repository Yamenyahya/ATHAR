import { Link, useParams } from 'react-router-dom';
import { opportunities, registrations } from '../api/endpoints.js';
import { CalendarIcon, ClockIcon, PinIcon } from '../components/Icons.jsx';
import PageHeader from '../components/PageHeader.jsx';
import SpotsMeter from '../components/SpotsMeter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import VerifiedBadge from '../components/VerifiedBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CAUSE_SDG } from '../constants.js';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatDuration, formatTime } from '../utils/format.js';

export default function OpportunityDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const opp = useAsync(() => opportunities.get(id), [id]);
  const mine = useAsync(() => (user?.role === 'volunteer' ? registrations.mine() : Promise.resolve(null)), [user?.id, id]);
  const o = opp.data?.opportunity;
  usePageTitle(o ? o.title : 'Activity');

  if (opp.status === 'loading') return <LoadingState label="Loading activity" />;
  if (opp.status === 'error') {
    return opp.error.status === 404 ? (
      <EmptyState title="We could not find that activity" action={<Link to="/" className="btn btn-primary btn-sm">Back to Discover</Link>}>It may have been removed, or the link is incorrect.</EmptyState>
    ) : (
      <ErrorState title="We could not load this activity" onRetry={opp.reload}>{opp.error.message}</ErrorState>
    );
  }

  const reg = mine.data?.data.find((r) => r.opportunity.id === o.id);
  const full = o.spotsLeft === 0;
  const closed = o.status !== 'open';

  let action;
  if (!user) action = <Link to="/login" state={{ next: `/opportunities/${o.id}/join` }} className="btn btn-primary w-100">Log in to join</Link>;
  else if (user.role !== 'volunteer') action = <p className="small mb-0 text-muted">Only volunteer accounts can join activities.</p>;
  else if (reg) action = <div className="alert alert-success mb-0" role="status">You are {reg.status === 'waitlisted' ? `on the waitlist (position ${reg.waitlistPosition})` : 'signed up'}. Your code is <strong>{reg.code}</strong>. <Link to="/my-activities">View my activities</Link></div>;
  else if (closed) action = <button type="button" className="btn btn-secondary w-100" disabled>This activity is {o.status}</button>;
  else action = <Link to={`/opportunities/${o.id}/join`} className="btn btn-primary w-100">{full ? 'Join the waitlist' : 'Join this activity'}</Link>;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3">
        <ol className="breadcrumb small mb-0">
          <li className="breadcrumb-item"><Link to="/">Discover</Link></li>
          <li className="breadcrumb-item active" aria-current="page">{o.cause}</li>
        </ol>
      </nav>
      <PageHeader title={o.title}>
        <p className="d-flex flex-wrap align-items-center gap-2 mb-0">
          <span className="fw-semibold">{o.organization.name}</span>
          <VerifiedBadge verified={o.organization.verified} />
          {o.urgent && <span className="tag tag-urgent">Urgent</span>}
          {o.smartFill && <span className="tag tag-smart">Smart Fill</span>}
        </p>
      </PageHeader>

      <div className="row g-4">
        <div className="col-lg-8">
          <section aria-labelledby="about-heading" className="mb-4"><h2 id="about-heading" className="h5">About this activity</h2><p>{o.description}</p></section>
          {o.requiredSkills.length > 0 && <section aria-labelledby="skills-heading" className="mb-4"><h2 id="skills-heading" className="h5">Skills that help</h2><p>{o.requiredSkills.join(', ')}</p></section>}
          {o.smartFill && (
            <section aria-labelledby="smart-heading" className="note-box mb-4">
              <h2 id="smart-heading" className="h6">How sign-ups work here</h2>
              <p className="mb-0 small">This organisation uses Smart Fill. Because some volunteers do not turn up, ATHAR may confirm a few more people than the number needed, based on each volunteer&apos;s attendance history. If you are waitlisted you are promoted automatically when a place opens.</p>
            </section>
          )}
          <p className="small text-muted">Supports {CAUSE_SDG[o.cause]}.</p>
        </div>
        <div className="col-lg-4">
          <aside className="side-card" aria-label="Activity summary and sign-up">
            <ul className="meta-list list-unstyled mb-3">
              <li><CalendarIcon /> {formatDate(o.startsAt)}, {formatTime(o.startsAt)}</li>
              <li><ClockIcon /> {formatDuration(o.durationHours)}</li>
              <li><PinIcon /> {o.mode === 'Online' ? o.venue : `${o.venue}, ${o.city}`}</li>
            </ul>
            <SpotsMeter capacity={o.capacity} filled={o.confirmedCount} label={`Spots filled for ${o.title}`} />
            {o.waitlistCount > 0 && <p className="small text-muted mt-2 mb-0">{o.waitlistCount} on the waitlist</p>}
            <div className="mt-3">{action}</div>
          </aside>
        </div>
      </div>
    </>
  );
}
