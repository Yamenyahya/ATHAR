import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fieldErrors } from '../api/client.js';
import { opportunities, organizations } from '../api/endpoints.js';
import FormField from '../components/FormField.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import VerifiedBadge from '../components/VerifiedBadge.jsx';
import { CITIES } from '../constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatTime } from '../utils/format.js';
import { firstError, isEmail, maxLength, minLength, required } from '../utils/validators.js';

const STATUS_LABEL = { open: 'Open', cancelled: 'Cancelled', completed: 'Completed' };

function OrganisationDetails() {
  const { refresh } = useAuth();
  const org = useAsync(() => organizations.me(), []);
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(null);
  const [touched, setTouched] = useState({});
  const [serverFields, setServerFields] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (org.status === 'loading') return <LoadingState label="Loading organisation details" />;
  if (org.status === 'error') return <ErrorState title="We could not load your organisation" onRetry={org.reload}>{org.error.message}</ErrorState>;
  const o = org.data.organization;

  const errors = values ? {
    name: firstError(required(values.name, 'Enter the organisation name.'), minLength(values.name, 3, 'Use at least 3 characters.'), maxLength(values.name, 100, 'Keep the name under 100 characters.')),
    contactEmail: firstError(required(values.contactEmail, 'Enter a contact email.'), isEmail(values.contactEmail, 'Enter an email like name@example.com.')),
  } : {};
  const shown = (k) => serverFields[k] || (touched[k] ? errors[k] : '');
  const set = (k) => (e) => { setServerFields((f) => ({ ...f, [k]: '' })); setValues((v) => ({ ...v, [k]: e.target.value })); };

  async function save(e) {
    e.preventDefault();
    setTouched({ name: true, contactEmail: true });
    if (Object.values(errors).some(Boolean)) return;
    setSaving(true); setError('');
    try {
      await organizations.update({ name: values.name.trim(), contactEmail: values.contactEmail.trim(), city: values.city || null });
      await refresh();
      setEditing(false); setMessage('Organisation details saved.'); org.reload();
    } catch (err) {
      const mapped = fieldErrors(err);
      if (err.code === 'ORG_NAME_TAKEN') mapped.name = err.message;
      setServerFields(mapped);
      setError(Object.keys(mapped).length ? '' : err.message);
    } finally { setSaving(false); }
  }

  return (
    <section aria-labelledby="org-heading" className="mb-5">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h2 id="org-heading" className="h4 mb-0">Organisation details</h2>
        {!editing && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => { setValues({ name: o.name, contactEmail: o.contactEmail, city: o.city || '' }); setTouched({}); setServerFields({}); setMessage(''); setEditing(true); }}>Edit details</button>}
      </div>
      {message && <div className="alert alert-success" role="status">{message}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {editing ? (
        <form className="form-panel" onSubmit={save} noValidate>
          <FormField id="org-name" label="Organisation name" required value={values.name} onChange={set('name')} onBlur={() => setTouched((t) => ({ ...t, name: true }))} error={shown('name')} />
          <FormField id="org-email" label="Contact email" required type="email" value={values.contactEmail} onChange={set('contactEmail')} onBlur={() => setTouched((t) => ({ ...t, contactEmail: true }))} error={shown('contactEmail')} />
          <FormField id="org-city" label="City" as="select" value={values.city} onChange={set('city')}>
            <option value="">Not set</option>
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </FormField>
          <p className="small text-muted">Verification is done by the ATHAR team and is not affected by these changes.</p>
          <div className="d-flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save details'}</button>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
          </div>
        </form>
      ) : (
        <dl className="detail-list small mb-0">
          <div><dt>Name</dt><dd>{o.name}</dd></div>
          <div><dt>Contact email</dt><dd>{o.contactEmail}</dd></div>
          <div><dt>City</dt><dd>{o.city || 'Not set'}</dd></div>
          <div><dt>Verification</dt><dd><VerifiedBadge verified={o.verified} /></dd></div>
        </dl>
      )}
    </section>
  );
}

export default function NgoDashboardPage() {
  usePageTitle('My organisation');
  const { user } = useAuth();
  const list = useAsync(() => opportunities.mine(), []);

  return (
    <>
      <PageHeader title={user.organization?.name || 'My organisation'} intro="Your activities, who has signed up, and whether you are likely to have enough people on the day.">
        {user.organization && <p className="mb-0"><VerifiedBadge verified={user.organization.verified} /></p>}
      </PageHeader>
      <div className="mb-4"><Link to="/post" className="btn btn-primary">Post a new activity</Link></div>

      <section aria-labelledby="acts-heading" className="mb-5">
        <h2 id="acts-heading" className="h4">Your activities</h2>
        {list.status === 'loading' && <LoadingState label="Loading your activities" />}
        {list.status === 'error' && <ErrorState title="We could not load your activities" onRetry={list.reload}>{list.error.message}</ErrorState>}
        {list.status === 'ready' && list.data.data.length === 0 && (
          <EmptyState title="You have not posted any activities yet" action={<Link to="/post" className="btn btn-primary btn-sm">Post your first activity</Link>}>Volunteers will see it on Discover straight away.</EmptyState>
        )}
        {list.status === 'ready' && list.data.data.length > 0 && (
          <div className="table-responsive">
            <table className="table align-middle org-table table-stack">
              <caption className="visually-hidden">Your activities</caption>
              <thead><tr><th scope="col">Activity</th><th scope="col">When</th><th scope="col" className="text-end">Confirmed</th><th scope="col" className="text-end">Waitlist</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {list.data.data.map((o) => (
                  <tr key={o.id}>
                    <th scope="row" className="fw-semibold">{o.title}{o.smartFill && <span className="tag tag-smart ms-2">Smart Fill</span>}</th>
                    <td data-label="When">{formatDate(o.startsAt)}, {formatTime(o.startsAt)}</td>
                    <td data-label="Confirmed" className="text-end">{o.confirmedCount} / {o.capacity}</td>
                    <td data-label="Waitlist" className="text-end">{o.waitlistCount}</td>
                    <td data-label="Status">{STATUS_LABEL[o.status] || o.status}</td>
                    <td className="text-end stack-actions"><Link to={`/ngo/activities/${o.id}`} className="btn btn-outline-primary btn-sm">Manage<span className="visually-hidden">: {o.title}</span></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <OrganisationDetails />
    </>
  );
}
