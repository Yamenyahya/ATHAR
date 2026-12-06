import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { opportunities, registrations } from '../api/endpoints.js';
import ActivityForm, { activityToValues, valuesToBody } from '../components/ActivityForm.jsx';
import AttendanceChart from '../components/AttendanceChart.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatTime } from '../utils/format.js';

const pct = (x) => `${Math.round(x * 100)}%`;

export default function NgoActivityPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useAsync(async () => {
    const [opp, plan, roster] = await Promise.all([opportunities.get(id), opportunities.fillPlan(id), opportunities.roster(id)]);
    return { opp: opp.opportunity, plan: plan.plan, roster: roster.data };
  }, [id]);
  usePageTitle(data.data ? `Manage: ${data.data.opp.title}` : 'Manage activity');
  const [capacity, setCapacity] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [editing, setEditing] = useState(false);

  if (data.status === 'loading') return <LoadingState label="Loading activity" />;
  if (data.status === 'error') {
    return [403, 404].includes(data.error.status)
      ? <EmptyState title="You cannot manage this activity" action={<Link to="/ngo" className="btn btn-primary btn-sm">Back to my organisation</Link>}>{data.error.message}</EmptyState>
      : <ErrorState title="We could not load this activity" onRetry={data.reload}>{data.error.message}</ErrorState>;
  }
  const { opp, plan, roster } = data.data;
  const started = new Date(opp.startsAt) <= new Date();

  async function run(fn, success) {
    setBusy(true); setMessage(''); setError('');
    try { await fn(); setMessage(success); data.reload(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  /* Sends only the fields that changed, so an unchanged time never trips the TIME_LOCKED rule. */
  async function saveDetails(values) {
    const before = valuesToBody(activityToValues(opp));
    const after = valuesToBody(values);
    const changes = {};
    for (const k of ['title', 'description', 'cause', 'city', 'venue', 'startsAt', 'durationHours', 'urgent']) {
      if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) changes[k] = after[k];
    }
    if (JSON.stringify(after.requiredSkills) !== JSON.stringify(opp.requiredSkills || [])) changes.requiredSkills = after.requiredSkills;
    if (Object.keys(changes).length === 0) { setEditing(false); setError(''); setMessage('Nothing changed.'); return; }
    await opportunities.update(opp.id, changes);
    setEditing(false); setError(''); setMessage('Activity details saved. Volunteers see the new details straight away.');
    data.reload();
  }

  const saveCapacity = (e) => {
    e.preventDefault();
    const n = Number(capacity);
    if (!Number.isInteger(n) || n < 1 || n > 500) { setError('Enter a whole number from 1 to 500.'); return; }
    run(() => opportunities.update(opp.id, { capacity: n }), `Capacity changed to ${n}. Waitlisted volunteers are promoted automatically if there is room.`).then(() => setCapacity(''));
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3"><ol className="breadcrumb small mb-0"><li className="breadcrumb-item"><Link to="/ngo">My organisation</Link></li><li className="breadcrumb-item active" aria-current="page">Manage</li></ol></nav>
      <PageHeader title={opp.title} intro={`${formatDate(opp.startsAt)}, ${formatTime(opp.startsAt)} at ${opp.venue}. Status: ${opp.status}.`} />
      {message && <div className="alert alert-success" role="status">{message}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      {opp.status === 'open' && (
        <section aria-labelledby="details-heading" className="mb-5">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <h2 id="details-heading" className="h4 mb-0">Activity details</h2>
            {!editing && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => { setMessage(''); setError(''); setEditing(true); }}>Edit details</button>}
          </div>
          {editing ? (
            <div className="form-panel">
              <ActivityForm mode="edit" initial={activityToValues(opp)} timeLocked={plan.confirmed > 0} submitLabel="Save changes" busyLabel="Saving..." onSubmit={saveDetails} onCancel={() => setEditing(false)} />
            </div>
          ) : (
            <dl className="detail-list small mb-0">
              <div><dt>Cause</dt><dd>{opp.cause}</dd></div>
              <div><dt>City</dt><dd>{opp.city}</dd></div>
              <div><dt>Length</dt><dd>{opp.durationHours} hours</dd></div>
              <div><dt>Skill needed</dt><dd>{opp.requiredSkills?.length ? opp.requiredSkills.join(', ') : 'None'}</dd></div>
              <div><dt>Urgent</dt><dd>{opp.urgent ? 'Yes' : 'No'}</dd></div>
            </dl>
          )}
        </section>
      )}

      <section aria-labelledby="plan-heading" className="plan-panel mb-5">
        <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
          <h2 id="plan-heading" className="h4 mb-0">Will enough volunteers turn up?</h2>
          <div className="form-check form-switch">
            <input className="form-check-input" type="checkbox" role="switch" id="smart-switch" checked={opp.smartFill} disabled={busy || opp.status !== 'open'} onChange={(e) => run(() => opportunities.update(opp.id, { smartFill: e.target.checked }), e.target.checked ? 'Smart Fill is on.' : 'Smart Fill is off.')} />
            <label className="form-check-label" htmlFor="smart-switch">Smart Fill</label>
          </div>
        </div>
        <p className="plan-advice">{plan.advice}</p>
        <div className="row g-4 align-items-center">
          <div className="col-lg-7"><AttendanceChart distribution={plan.distribution} capacity={plan.capacity} probabilityOfEnough={plan.probabilityOfEnoughVolunteers} /></div>
          <div className="col-lg-5">
            <dl className="plan-stats">
              <div><dt>Confirmed</dt><dd>{plan.confirmed} of {plan.capacity} needed</dd></div>
              <div><dt>Expected to turn up</dt><dd>{plan.expectedAttendance}</dd></div>
              <div><dt>Chance of enough people</dt><dd>{pct(plan.probabilityOfEnoughVolunteers)} <span className="small text-muted">(target {pct(plan.target)})</span></dd></div>
              <div><dt>Expected shortfall</dt><dd>{plan.expectedShortfall} people</dd></div>
              <div><dt>Expected extra people</dt><dd>{plan.expectedSurplus}</dd></div>
              <div><dt>Most sign-ups accepted</dt><dd>{plan.maxConfirmed}</dd></div>
            </dl>
          </div>
        </div>
        <form onSubmit={saveCapacity} className="row g-2 align-items-end mt-3">
          <div className="col-auto"><label htmlFor="cap" className="form-label small mb-1">Volunteers needed (now {opp.capacity})</label><input id="cap" className="form-control" type="number" min="1" max="500" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} disabled={opp.status !== 'open'} /></div>
          <div className="col-auto"><button type="submit" className="btn btn-outline-primary" disabled={busy || opp.status !== 'open' || capacity === ''}>Change</button></div>
        </form>
      </section>

      <section aria-labelledby="roster-heading" className="mb-5">
        <h2 id="roster-heading" className="h4">Volunteers ({roster.length})</h2>
        {roster.length === 0 ? <p className="text-muted">Nobody has signed up yet.</p> : (
          <div className="table-responsive">
            <table className="table align-middle org-table table-stack">
              <caption className="visually-hidden">Volunteers who signed up</caption>
              <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Reliability</th><th scope="col">Phone</th><th scope="col">Notes</th>{started && <th scope="col">Attendance</th>}</tr></thead>
              <tbody>
                {roster.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="fw-semibold">{r.volunteer.fullName}</th>
                    <td data-label="Status">{r.status.replace('_', ' ')}</td>
                    <td data-label="Reliability">{pct(r.reliability.probability)}{r.reliability.sparse && <span className="tag tag-skill ms-2">New</span>}</td>
                    <td data-label="Phone">{r.volunteer.phone || 'n/a'}</td>
                    <td data-label="Notes" className="small">{r.notes || '-'}</td>
                    {started && (
                      <td data-label="Attendance">
                        {['confirmed', 'attended', 'no_show'].includes(r.status) && (
                          <span className="d-flex gap-2">
                            <button type="button" className="btn btn-outline-primary btn-sm" disabled={busy || r.status === 'attended'} onClick={() => run(() => registrations.update(r.id, { status: 'attended' }), `${r.volunteer.fullName} marked as attended.`)}>Attended</button>
                            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy || r.status === 'no_show'} onClick={() => run(() => registrations.update(r.id, { status: 'no_show' }), `${r.volunteer.fullName} marked as absent.`)}>Absent</button>
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small text-muted">Reliability is the estimated chance a volunteer turns up, learned from the attendance you record here. New volunteers start at 70%.</p>
      </section>

      {opp.status === 'open' && started && (
        <section aria-labelledby="complete-heading" className="mb-4">
          <h2 id="complete-heading" className="h5">After the activity</h2>
          <p className="small text-muted mb-2">Record attendance above, then close the activity so it no longer appears on Discover.</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => opportunities.update(opp.id, { status: 'completed' }), 'Activity marked as completed.')}>Mark as completed</button>
        </section>
      )}

      {opp.status === 'open' && (
        <section aria-labelledby="danger-heading" className="danger-zone">
          <h2 id="danger-heading" className="h5">Cancel or delete</h2>
          {confirmCancel ? (
            <p className="d-flex flex-wrap gap-2 align-items-center">
              <span>Cancel this activity and every sign-up?</span>
              <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => run(() => opportunities.update(opp.id, { status: 'cancelled' }), 'Activity cancelled.').then(() => setConfirmCancel(false))}>Yes, cancel it</button>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirmCancel(false)}>Keep it</button>
            </p>
          ) : (
            <p className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setConfirmCancel(true)}>Cancel activity</button>
              <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={async () => { setError(''); try { await opportunities.remove(opp.id); navigate('/ngo'); } catch (err) { setError(err.message); } }}>Delete (only if nobody signed up)</button>
            </p>
          )}
        </section>
      )}
    </>
  );
}
