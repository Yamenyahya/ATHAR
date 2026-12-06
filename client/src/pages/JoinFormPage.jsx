import { useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { fieldErrors } from '../api/client.js';
import { opportunities } from '../api/endpoints.js';
import ErrorSummary from '../components/ErrorSummary.jsx';
import FormField, { CheckField } from '../components/FormField.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatDuration, formatTime } from '../utils/format.js';
import { firstError, maxLength, required } from '../utils/validators.js';

const FIELD_IDS = { transport: 'j-transport', notes: 'j-notes', commit: 'j-commit' };
const REASONS = {
  spot_available: 'A place was free, so you are confirmed.',
  overbooked_to_cover_expected_no_shows: 'You are confirmed. This organisation uses Smart Fill: because some confirmed volunteers are unlikely to turn up, ATHAR accepted a few extra sign-ups.',
  full: 'All places are taken, so you are on the waitlist. You will be promoted automatically if someone cancels.',
  target_confidence_met: 'You are on the waitlist: the team is already very likely to be fully staffed. You will be promoted if that changes.',
  overbook_limit_reached: 'You are on the waitlist: the maximum number of sign-ups was reached. You will be promoted if someone cancels.',
};

export default function JoinFormPage() {
  const { id } = useParams();
  const { user, ready } = useAuth();
  const opp = useAsync(() => opportunities.get(id), [id]);
  const o = opp.data?.opportunity;
  usePageTitle(o ? `Join: ${o.title}` : 'Join activity');

  const [values, setValues] = useState({ transport: '', notes: '', commit: false });
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [serverFields, setServerFields] = useState({});
  const [result, setResult] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const summaryRef = useRef(null);

  if (!ready || opp.status === 'loading') return <LoadingState label="Loading activity" />;
  if (!user) return <Navigate to="/login" replace state={{ next: `/opportunities/${id}/join` }} />;
  if (user.role !== 'volunteer') return <EmptyState title="Only volunteers can join activities" action={<Link to="/" className="btn btn-primary btn-sm">Back to Discover</Link>}>You are signed in as an organisation.</EmptyState>;
  if (opp.status === 'error') return <ErrorState title="We could not load this activity" onRetry={opp.reload}>{opp.error.message}</ErrorState>;

  const errors = {
    transport: required(values.transport, 'Choose how you plan to get there.'),
    notes: maxLength(values.notes, 200, 'Keep your note under 200 characters.'),
    commit: values.commit ? '' : `Confirm that you can stay for the full ${formatDuration(o.durationHours)}.`,
  };
  const shown = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, serverFields[k] || (touched[k] ? m : '')]));
  const update = (name) => (e) => { setServerFields((s) => ({ ...s, [name]: '' })); setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  async function submit(e) {
    e.preventDefault();
    setSubmitError(null);
    setTouched({ transport: true, notes: true, commit: true });
    if (Object.values(errors).some(Boolean)) { setShowSummary(true); setTimeout(() => summaryRef.current?.focus(), 0); return; }
    setShowSummary(false);
    setSubmitting(true);
    try {
      const body = { transport: values.transport, ...(values.notes.trim() ? { notes: values.notes.trim() } : {}) };
      setResult(await opportunities.join(o.id, body));
    } catch (err) {
      setServerFields(fieldErrors(err));
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    const waitlisted = result.registration.status === 'waitlisted';
    return (
      <div className="form-panel mx-auto" role="status">
        <PageHeader title={waitlisted ? 'You are on the waitlist' : 'You are signed up'} />
        <p><strong>{o.title}</strong>, {formatDate(o.startsAt)} at {formatTime(o.startsAt)}.</p>
        <p>{REASONS[result.decision.reason] || ''}</p>
        <p className="confirm-code">Your code: <strong>{result.registration.code}</strong></p>
        <div className="d-flex flex-wrap gap-2 mt-2">
          <Link to="/my-activities" className="btn btn-primary">View my activities</Link>
          <Link to="/" className="btn btn-outline-primary">Find another activity</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="form-panel mx-auto">
      <nav aria-label="Breadcrumb" className="mb-3">
        <ol className="breadcrumb small mb-0">
          <li className="breadcrumb-item"><Link to="/">Discover</Link></li>
          <li className="breadcrumb-item"><Link to={`/opportunities/${o.id}`}>{o.title}</Link></li>
          <li className="breadcrumb-item active" aria-current="page">Join</li>
        </ol>
      </nav>
      <PageHeader title={o.spotsLeft === 0 ? 'Join the waitlist' : 'Join this activity'} intro={`${o.title}, ${formatDate(o.startsAt)} at ${formatTime(o.startsAt)}.`} />
      {showSummary && <ErrorSummary ref={summaryRef} errors={errors} fieldIds={FIELD_IDS} />}
      {submitError && (
        <div className="alert alert-danger" role="alert">
          <strong>{submitError.code === 'TIME_CONFLICT' ? 'Time clash.' : 'Sign-up failed.'}</strong> {submitError.message}
        </div>
      )}
      <form onSubmit={submit} noValidate>
        <p className="small text-muted">Joining as {user.fullName} ({user.email}).</p>
        <FormField id="j-transport" label="How will you get there?" required as="select" value={values.transport} onChange={update('transport')} onBlur={blur('transport')} error={shown.transport}>
          <option value="">Choose one</option>
          <option value="own">I have my own transport</option>
          <option value="ride-share">I need a ride-share</option>
          <option value="public">I will use public transport</option>
        </FormField>
        <FormField id="j-notes" label="Anything the NGO should know? (optional)" as="textarea" rows={3} hint={`${values.notes.length} of 200 characters. Skills, allergies or accessibility needs.`} value={values.notes} onChange={update('notes')} onBlur={blur('notes')} error={shown.notes} />
        <CheckField id="j-commit" label={`I can stay for the full ${formatDuration(o.durationHours)}.`} checked={values.commit} onChange={update('commit')} onBlur={blur('commit')} error={shown.commit} />
        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
          {submitting ? (<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Saving your place...</>) : 'Confirm my place'}
        </button>
      </form>
    </div>
  );
}
