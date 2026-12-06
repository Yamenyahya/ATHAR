import { useRef, useState } from 'react';
import ErrorSummary from './ErrorSummary.jsx';
import FormField, { CheckField } from './FormField.jsx';
import { fieldErrors } from '../api/client.js';
import { CAUSES, CITIES, SKILLS } from '../constants.js';
import { todayInputValue } from '../utils/format.js';
import { firstError, isIntegerInRange, maxLength, minLength, required } from '../utils/validators.js';

export const EMPTY_ACTIVITY = { title: '', cause: '', city: '', venue: '', date: '', time: '', durationHours: '3', capacity: '', skill: '', urgent: false, smartFill: false, description: '' };

/* Turns a saved activity into form values (local date and time in the browser's time zone). */
export function activityToValues(o) {
  const d = new Date(o.startsAt);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    title: o.title, cause: o.cause, city: o.city, venue: o.venue,
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    durationHours: String(o.durationHours), capacity: String(o.capacity), skill: o.requiredSkills?.[0] || '',
    urgent: !!o.urgent, smartFill: !!o.smartFill, description: o.description,
  };
}

/* Turns form values into an API body. */
export function valuesToBody(v) {
  return {
    title: v.title.trim(), description: v.description.trim(), cause: v.cause, city: v.city, mode: 'On-site', venue: v.venue.trim(),
    startsAt: new Date(`${v.date}T${v.time}`).toISOString(), durationHours: Number(v.durationHours), capacity: Number(v.capacity),
    requiredSkills: v.skill ? [v.skill] : [], urgent: v.urgent, smartFill: v.smartFill,
  };
}

function validate(v, { timeLocked, withCapacity }) {
  return {
    title: firstError(required(v.title, 'Give the activity a title.'), minLength(v.title, 8, 'Make the title at least 8 characters so volunteers understand it.'), maxLength(v.title, 120, 'Keep the title under 120 characters.')),
    cause: required(v.cause, 'Choose a cause.'),
    city: required(v.city, 'Choose a city.'),
    venue: firstError(required(v.venue, 'Enter the venue or meeting point.'), minLength(v.venue, 5, 'Add a little more detail about the venue.'), maxLength(v.venue, 200, 'Keep the venue under 200 characters.')),
    date: timeLocked ? '' : firstError(required(v.date, 'Choose a date.'), v.date && v.date < todayInputValue() ? 'Choose today or a future date.' : ''),
    time: timeLocked ? '' : firstError(required(v.time, 'Choose a start time.'), v.date && v.time && new Date(`${v.date}T${v.time}`) <= new Date() ? 'Choose a start time in the future.' : ''),
    durationHours: timeLocked ? '' : isIntegerInRange(v.durationHours, 1, 12, 'Enter a whole number of hours from 1 to 12.'),
    capacity: withCapacity ? isIntegerInRange(v.capacity, 1, 500, 'Enter how many volunteers you need, from 1 to 500.') : '',
    description: firstError(required(v.description, 'Describe what volunteers will do.'), minLength(v.description, 30, 'Write at least 30 characters so volunteers know what to expect.'), maxLength(v.description, 1000, 'Keep the description under 1000 characters.')),
  };
}

const FIELD_IDS = { title: 'p-title', cause: 'p-cause', city: 'p-city', venue: 'p-venue', date: 'p-date', time: 'p-time', durationHours: 'p-duration', capacity: 'p-capacity', description: 'p-desc' };

/*
 * The activity form used to post a new activity and to edit an existing one.
 * mode="create": all fields, including capacity and Smart Fill.
 * mode="edit": capacity and Smart Fill are managed separately on the manage page; date, time and hours are
 * locked when volunteers are already confirmed (the API refuses that change with TIME_LOCKED).
 */
export default function ActivityForm({ mode = 'create', initial = EMPTY_ACTIVITY, timeLocked = false, onSubmit, submitLabel, busyLabel, onCancel }) {
  const withCapacity = mode === 'create';
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [serverFields, setServerFields] = useState({});
  const [showSummary, setShowSummary] = useState(false);
  const summaryRef = useRef(null);

  const errors = validate(values, { timeLocked, withCapacity });
  const visible = Object.fromEntries(Object.entries(errors).map(([k, msg]) => [k, serverFields[k] || (touched[k] ? msg : '')]));
  const update = (name) => (e) => { setServerFields((f) => ({ ...f, [name]: '' })); setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError('');
    setTouched(Object.fromEntries(Object.keys(FIELD_IDS).map((k) => [k, true])));
    if (Object.values(errors).some(Boolean)) {
      setShowSummary(true);
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }
    setShowSummary(false);
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (err) {
      const mapped = fieldErrors(err);
      if (mapped.startsAt) { mapped.date = mapped.startsAt; delete mapped.startsAt; }
      setServerFields(mapped);
      setSubmitError(Object.keys(mapped).length ? 'Please fix the highlighted fields.' : err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const p = mode === 'edit' ? 'e' : 'p'; // keeps ids unique if both forms were ever on one page
  const ids = Object.fromEntries(Object.entries(FIELD_IDS).map(([k, id]) => [k, id.replace(/^p-/, `${p}-`)]));

  return (
    <>
      {showSummary && <ErrorSummary ref={summaryRef} errors={errors} fieldIds={ids} />}
      {submitError && (
        <div className="alert alert-danger" role="alert"><strong>{mode === 'edit' ? 'Saving failed.' : 'Posting failed.'}</strong> {submitError}</div>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <FormField id={ids.title} label="Activity title" required value={values.title} onChange={update('title')} onBlur={blur('title')} error={visible.title} />
        <div className="row">
          <div className="col-md-6">
            <FormField id={ids.cause} label="Cause" required as="select" value={values.cause} onChange={update('cause')} onBlur={blur('cause')} error={visible.cause}>
              <option value="">Choose one</option>
              {CAUSES.map((c) => <option key={c}>{c}</option>)}
            </FormField>
          </div>
          <div className="col-md-6">
            <FormField id={ids.city} label="City" required as="select" value={values.city} onChange={update('city')} onBlur={blur('city')} error={visible.city}>
              <option value="">Choose one</option>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </FormField>
          </div>
        </div>
        <FormField id={ids.venue} label="Venue or meeting point" required value={values.venue} onChange={update('venue')} onBlur={blur('venue')} error={visible.venue} />
        {timeLocked && <p className="small text-muted mb-2">The date, time and length are locked because volunteers are already confirmed. To move the activity, cancel it and post a new one.</p>}
        <div className="row">
          <div className="col-6 col-md-4"><FormField id={ids.date} label="Date" required type="date" min={todayInputValue()} disabled={timeLocked} value={values.date} onChange={update('date')} onBlur={blur('date')} error={visible.date} /></div>
          <div className="col-6 col-md-4"><FormField id={ids.time} label="Start time" required type="time" disabled={timeLocked} value={values.time} onChange={update('time')} onBlur={blur('time')} error={visible.time} /></div>
          <div className="col-6 col-md-2"><FormField id={ids.durationHours} label="Hours" required type="number" min="1" max="12" inputMode="numeric" disabled={timeLocked} value={values.durationHours} onChange={update('durationHours')} onBlur={blur('durationHours')} error={visible.durationHours} /></div>
          {withCapacity && <div className="col-6 col-md-2"><FormField id={ids.capacity} label="Volunteers" required type="number" min="1" max="500" inputMode="numeric" value={values.capacity} onChange={update('capacity')} onBlur={blur('capacity')} error={visible.capacity} /></div>}
        </div>
        <FormField id={`${p}-skill`} label="Skill needed (optional)" as="select" value={values.skill} onChange={update('skill')}>
          <option value="">No special skill</option>
          {SKILLS.map((s) => <option key={s}>{s}</option>)}
        </FormField>
        <FormField id={ids.description} label="What will volunteers do?" required as="textarea" rows={4} hint={`${values.description.length} of 1000 characters.`} value={values.description} onChange={update('description')} onBlur={blur('description')} error={visible.description} />
        <CheckField id={`${p}-urgent`} label="Mark as urgent (we need people within a few days)" checked={values.urgent} onChange={update('urgent')} />
        {withCapacity && <CheckField id={`${p}-smart`} label="Turn on Smart Fill: accept a few extra sign-ups when volunteers are likely to no-show" checked={values.smartFill} onChange={update('smartFill')} />}
        <div className="d-flex flex-wrap gap-2">
          <button type="submit" className={`btn btn-primary${mode === 'create' ? ' btn-lg' : ''}`} disabled={submitting}>
            {submitting ? (<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />{busyLabel}</>) : submitLabel}
          </button>
          {onCancel && <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={submitting}>Cancel</button>}
        </div>
      </form>
    </>
  );
}
