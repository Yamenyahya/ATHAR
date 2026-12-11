import { useState } from 'react';
import { Link } from 'react-router-dom';
import { registrations } from '../api/endpoints.js';
import FormField from '../components/FormField.jsx';
import OpportunityCard from '../components/OpportunityCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatTime } from '../utils/format.js';

const TRANSPORT = { own: 'Own transport', 'ride-share': 'Needs a ride-share', public: 'Public transport' };

/* Lets a volunteer change how they will travel and their note to the NGO, while the sign-up is still active. */
function EditRegistration({ reg, onSaved, onCancel }) {
  const [transport, setTransport] = useState(reg.transport || '');
  const [notes, setNotes] = useState(reg.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    if (!transport) { setError('Choose how you will get there.'); return; }
    if (notes.length > 200) { setError('Keep the note under 200 characters.'); return; }
    setSaving(true); setError('');
    try { await registrations.update(reg.id, { transport, notes: notes.trim() }); onSaved(); } catch (err) { setError(err.message); setSaving(false); }
  }
  return (
    <form className="edit-reg mt-2" onSubmit={save} noValidate aria-label={`Edit your sign-up for ${reg.opportunity.title}`}>
      {error && <div className="alert alert-danger py-2 small" role="alert">{error}</div>}
      <FormField id={`t-${reg.id}`} label="How will you get there?" required as="select" value={transport} onChange={(e) => setTransport(e.target.value)}>
        <option value="">Choose one</option>
        <option value="own">I have my own transport</option>
        <option value="ride-share">I need a ride-share</option>
        <option value="public">I will use public transport</option>
      </FormField>
      <FormField id={`n-${reg.id}`} label="Note to the NGO (optional)" as="textarea" rows={2} hint={`${notes.length} of 200 characters.`} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

const LABEL = { confirmed: 'Confirmed', waitlisted: 'Waitlisted', attended: 'Attended', no_show: 'Marked absent' };
const EVENT_TEXT = {
  confirmed: 'You were confirmed', waitlisted: 'You joined the waitlist', promoted: 'You were promoted from the waitlist',
  promotion_skipped: 'A promotion was skipped (time clash)', cancelled: 'Cancelled', attended: 'Marked as attended', no_show: 'Marked as absent',
};

export default function MyActivitiesPage() {
  usePageTitle('My activities');
  const list = useAsync(() => registrations.mine(), []);
  const [confirming, setConfirming] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [history, setHistory] = useState({});
  const [editingId, setEditingId] = useState('');

  async function cancel(reg) {
    setError('');
    try {
      await registrations.cancel(reg.id);
      setConfirming('');
      setNotice(`Your place in ${reg.opportunity.title} was cancelled.`);
      list.reload();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleHistory(reg) {
    if (history[reg.id]) { setHistory(({ [reg.id]: _gone, ...rest }) => rest); return; }
    try {
      const r = await registrations.events(reg.id);
      setHistory((h) => ({ ...h, [reg.id]: r.data }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHeader title="My activities" intro="Activities you have signed up for, and where you stand on any waitlist." />
      <p className="visually-hidden" role="status" aria-live="polite">{notice}</p>
      {notice && <div className="alert alert-success" aria-hidden="true">{notice}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {list.status === 'loading' && <LoadingState />}
      {list.status === 'error' && <ErrorState title="We could not load your activities" onRetry={list.reload}>{list.error.message}</ErrorState>}
      {list.status === 'ready' && list.data.data.length === 0 && (
        <EmptyState title="You have not signed up for anything yet" action={<Link to="/" className="btn btn-primary btn-sm">Find an activity</Link>}>Pick an activity on Discover and it will appear here.</EmptyState>
      )}
      {list.status === 'ready' && list.data.data.length > 0 && (
        <div className="row g-4">
          {list.data.data.map((reg) => (
            <div key={reg.id} className="col-12 col-md-6 col-xl-4 reg-col">
              <OpportunityCard
                opportunity={reg.opportunity}
                actions={
                  ['confirmed', 'waitlisted'].includes(reg.status) && (confirming === reg.id ? (
                    <span className="d-flex flex-wrap gap-2 align-items-center">
                      <span className="small">Cancel your place?</span>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => cancel(reg)}>Yes, cancel</button>
                      <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirming('')}>Keep it</button>
                    </span>
                  ) : (
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirming(reg.id)}>Cancel my place</button>
                  ))
                }
              >
                <p className="mb-3">
                  <span className={`tag ${reg.status === 'confirmed' ? 'tag-ok' : 'tag-skill'}`}>{LABEL[reg.status]}{reg.status === 'waitlisted' ? `, position ${reg.waitlistPosition}` : ''}</span>
                </p>
              </OpportunityCard>
              <p className="small mt-2 mb-1">{TRANSPORT[reg.transport] || 'Transport not set'}{reg.notes ? <> &middot; <span className="text-muted">Note: {reg.notes}</span></> : ''}</p>
              {['confirmed', 'waitlisted'].includes(reg.status) && (editingId === reg.id
                ? <EditRegistration reg={reg} onCancel={() => setEditingId('')} onSaved={() => { setEditingId(''); setNotice(`Your details for ${reg.opportunity.title} were saved.`); list.reload(); }} />
                : <button type="button" className="btn btn-link btn-sm p-0" onClick={() => { setNotice(''); setEditingId(reg.id); }}>Edit my details<span className="visually-hidden">: {reg.opportunity.title}</span></button>)}
              <p className="small text-muted mt-2 mb-1">Code: <strong>{reg.code}</strong> &middot; <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => toggleHistory(reg)} aria-expanded={Boolean(history[reg.id])}>{history[reg.id] ? 'Hide history' : 'Why this status?'}</button></p>
              {history[reg.id] && history[reg.id].length === 0 && <p className="small text-muted">No decisions have been recorded for this sign-up yet.</p>}
              {history[reg.id] && history[reg.id].length > 0 && (
                <ol className="small history-list">
                  {history[reg.id].map((e) => (
                    <li key={e.id}>{EVENT_TEXT[e.event] || e.event}, {formatDate(e.createdAt)} {formatTime(e.createdAt)}{e.detail?.decision?.reason ? `: ${e.detail.decision.reason.replaceAll('_', ' ')}` : e.detail?.reason ? `: ${e.detail.reason.replaceAll('_', ' ')}` : ''}</li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
