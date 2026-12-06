import { useEffect, useState } from 'react';
import { fieldErrors } from '../api/client.js';
import { profile } from '../api/endpoints.js';
import PageHeader from '../components/PageHeader.jsx';
import FormField from '../components/FormField.jsx';
import { ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import { CAUSES, CITIES, SKILLS, WEEKDAYS } from '../constants.js';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { isEgyptianMobile } from '../utils/validators.js';

const hourLabel = (h) => `${String(h % 24).padStart(2, '0')}:00`;

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export default function ProfilePage() {
  usePageTitle('My profile');
  const loaded = useAsync(() => profile.get(), []);
  const [form, setForm] = useState(null);
  const [slot, setSlot] = useState({ weekday: 5, startHour: 8, endHour: 16 });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fieldErr, setFieldErr] = useState({});

  useEffect(() => {
    if (loaded.data) {
      const p = loaded.data.profile;
      setForm({ fullName: p.fullName, phone: p.phone || '', city: p.city || '', skills: p.skills, interests: p.interests, availability: p.availability });
    }
  }, [loaded.data]);

  if (loaded.status === 'loading' || !form) return loaded.status === 'error' ? <ErrorState title="We could not load your profile" onRetry={loaded.reload}>{loaded.error.message}</ErrorState> : <LoadingState label="Loading your profile" />;
  const rel = loaded.data.profile.reliability;

  const toggle = (key, value) => setForm((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((x) => x !== value) : [...f[key], value] }));
  const addSlot = () => {
    if (slot.endHour <= slot.startHour) { setError('The end time must be after the start time.'); return; }
    setError('');
    setForm((f) => (f.availability.some((s) => s.weekday === slot.weekday && s.startHour === slot.startHour && s.endHour === slot.endHour) ? f : { ...f, availability: [...f.availability, { ...slot }] }));
  };

  async function save(e) {
    e.preventDefault();
    setMessage(''); setError(''); setFieldErr({});
    const phoneProblem = form.phone && isEgyptianMobile(form.phone);
    if (phoneProblem) { setFieldErr({ phone: phoneProblem }); return; }
    setSaving(true);
    try {
      await profile.update({ fullName: form.fullName.trim(), phone: form.phone ? form.phone.replace(/[\s-]/g, '') : null, city: form.city || null, skills: form.skills, interests: form.interests, availability: form.availability });
      setMessage('Profile saved. Your recommendations on Discover now use these details.');
      loaded.reload();
    } catch (err) {
      setFieldErr(fieldErrors(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="form-panel">
      <PageHeader title="My profile" intro="Tell ATHAR about your skills and free time. This is how recommendations are matched to you." />
      <p className="note-box small">
        <strong>Your attendance record:</strong> {rel.attended} attended, {rel.noShow} missed. Estimated reliability {Math.round(rel.probability * 100)}%
        {rel.attended + rel.noShow < 3 ? ' (new volunteers start at 70% until there is more history)' : ''}. Organisations that use Smart Fill use this to plan how many sign-ups to accept.
      </p>
      {message && <div className="alert alert-success" role="status">{message}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <form onSubmit={save} noValidate>
        <FormField id="p-name" label="Full name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} error={fieldErr.fullName} />
        <div className="row">
          <div className="col-md-6"><FormField id="p-phone" label="Mobile number (optional)" type="tel" hint="Example: 010 1234 5678" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={fieldErr.phone} /></div>
          <div className="col-md-6">
            <FormField id="p-city" label="City" as="select" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}>
              <option value="">Not set</option>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </FormField>
          </div>
        </div>
        <fieldset className="mb-3"><legend className="form-label fw-semibold fs-6">My skills</legend>
          {SKILLS.map((s) => (<div className="form-check form-check-inline" key={s}><input className="form-check-input" type="checkbox" id={`sk-${slug(s)}`} checked={form.skills.includes(s)} onChange={() => toggle('skills', s)} /><label className="form-check-label" htmlFor={`sk-${slug(s)}`}>{s}</label></div>))}
        </fieldset>
        <fieldset className="mb-3"><legend className="form-label fw-semibold fs-6">Causes I care about</legend>
          {CAUSES.map((c) => (<div className="form-check form-check-inline" key={c}><input className="form-check-input" type="checkbox" id={`in-${slug(c)}`} checked={form.interests.includes(c)} onChange={() => toggle('interests', c)} /><label className="form-check-label" htmlFor={`in-${slug(c)}`}>{c}</label></div>))}
        </fieldset>

        <fieldset className="mb-3">
          <legend className="form-label fw-semibold fs-6">When I am free (Cairo time)</legend>
          {form.availability.length === 0 ? <p className="small text-muted">No free hours added yet.</p> : (
            <ul className="slot-list list-unstyled">
              {form.availability.map((s) => (
                <li key={`${s.weekday}-${s.startHour}-${s.endHour}`}>
                  {WEEKDAYS[s.weekday]}, {hourLabel(s.startHour)} to {hourLabel(s.endHour)}
                  <button type="button" className="btn btn-link btn-sm" onClick={() => setForm((f) => ({ ...f, availability: f.availability.filter((x) => x !== s) }))} aria-label={`Remove ${WEEKDAYS[s.weekday]} ${hourLabel(s.startHour)} to ${hourLabel(s.endHour)}`}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          <div className="row g-2 align-items-end">
            <div className="col-6 col-md-4"><label htmlFor="slot-day" className="form-label small">Day</label>
              <select id="slot-day" className="form-select" value={slot.weekday} onChange={(e) => setSlot({ ...slot, weekday: Number(e.target.value) })}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
            <div className="col-3 col-md-3"><label htmlFor="slot-from" className="form-label small">From</label>
              <select id="slot-from" className="form-select" value={slot.startHour} onChange={(e) => setSlot({ ...slot, startHour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
            <div className="col-3 col-md-3"><label htmlFor="slot-to" className="form-label small">To</label>
              <select id="slot-to" className="form-select" value={slot.endHour} onChange={(e) => setSlot({ ...slot, endHour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{hourLabel(h + 1)}</option>)}</select></div>
            <div className="col-12 col-md-2"><button type="button" className="btn btn-outline-primary w-100" onClick={addSlot}>Add</button></div>
          </div>
        </fieldset>

        <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
      </form>
    </div>
  );
}
