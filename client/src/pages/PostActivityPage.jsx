import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ErrorSummary from '../components/ErrorSummary.jsx';
import FormField, { CheckField } from '../components/FormField.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { fieldErrors } from '../api/client.js';
import { opportunities } from '../api/endpoints.js';
import { CAUSES, CITIES, SKILLS } from '../constants.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { todayInputValue } from '../utils/format.js';
import { firstError, isIntegerInRange, maxLength, minLength, required } from '../utils/validators.js';

const INITIAL = { title: '', cause: '', city: '', venue: '', date: '', time: '', durationHours: '3', capacity: '', skill: '', urgent: false, smartFill: false, mode: 'On-site', description: '' };
const FIELD_IDS = { title: 'p-title', cause: 'p-cause', city: 'p-city', venue: 'p-venue', date: 'p-date', time: 'p-time', durationHours: 'p-duration', capacity: 'p-capacity', description: 'p-desc' };

function validate(v) {
  return {
    title: firstError(required(v.title, 'Give the activity a title.'), minLength(v.title, 8, 'Make the title at least 8 characters so volunteers understand it.')),
    cause: required(v.cause, 'Choose a cause.'),
    city: required(v.city, 'Choose a city.'),
    venue: firstError(required(v.venue, 'Enter the venue or meeting point.'), minLength(v.venue, 5, 'Add a little more detail about the venue.')),
    date: firstError(required(v.date, 'Choose a date.'), v.date && v.date < todayInputValue() ? 'Choose today or a future date.' : ''),
    time: required(v.time, 'Choose a start time.'),
    durationHours: isIntegerInRange(v.durationHours, 1, 12, 'Enter a whole number of hours from 1 to 12.'),
    capacity: isIntegerInRange(v.capacity, 1, 500, 'Enter how many volunteers you need, from 1 to 500.'),
    description: firstError(required(v.description, 'Describe what volunteers will do.'), minLength(v.description, 30, 'Write at least 30 characters so volunteers know what to expect.'), maxLength(v.description, 400, 'Keep the description under 400 characters.')),
  };
}

export default function PostActivityPage() {
  usePageTitle('Post an activity');
  const [values, setValues] = useState(INITIAL);
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [created, setCreated] = useState(null);
  const [serverFields, setServerFields] = useState({});
  const [showSummary, setShowSummary] = useState(false);
  const summaryRef = useRef(null);

  const errors = validate(values);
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
      const saved = await opportunities.create({
        title: values.title.trim(),
        description: values.description.trim(),
        cause: values.cause,
        city: values.city,
        mode: 'On-site',
        venue: values.venue.trim(),
        startsAt: new Date(`${values.date}T${values.time}`).toISOString(),
        durationHours: Number(values.durationHours),
        capacity: Number(values.capacity),
        requiredSkills: values.skill ? [values.skill] : [],
        urgent: values.urgent,
        smartFill: values.smartFill,
      });
      setCreated(saved.opportunity);
    } catch (err) {
      const mapped = fieldErrors(err);
      setServerFields(mapped);
      setSubmitError(Object.keys(mapped).length ? 'Please fix the highlighted fields.' : err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="form-panel mx-auto" role="status">
        <PageHeader title="Your activity is posted" />
        <p>
          <strong>{created.title}</strong> now appears on Discover as soon as it is posted.
        </p>
        <div className="d-flex flex-wrap gap-2">
          <Link to={`/ngo/activities/${created.id}`} className="btn btn-primary">Manage this activity</Link>
          <Link to={`/opportunities/${created.id}`} className="btn btn-outline-primary">See how volunteers view it</Link>
          <button type="button" className="btn btn-outline-primary" onClick={() => { setCreated(null); setValues(INITIAL); setTouched({}); }}>
            Post another activity
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="form-panel mx-auto">
      <PageHeader title="Post an activity" intro="Tell volunteers when, where and how many people you need." />

      {showSummary && <ErrorSummary ref={summaryRef} errors={errors} fieldIds={FIELD_IDS} />}
      {submitError && (
        <div className="alert alert-danger" role="alert">
          <strong>Posting failed.</strong> {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <FormField id="p-title" label="Activity title" required value={values.title} onChange={update('title')} onBlur={blur('title')} error={visible.title} />
        <div className="row">
          <div className="col-md-6">
            <FormField id="p-cause" label="Cause" required as="select" value={values.cause} onChange={update('cause')} onBlur={blur('cause')} error={visible.cause}>
              <option value="">Choose one</option>
              {CAUSES.map((c) => <option key={c}>{c}</option>)}
            </FormField>
          </div>
          <div className="col-md-6">
            <FormField id="p-city" label="City" required as="select" value={values.city} onChange={update('city')} onBlur={blur('city')} error={visible.city}>
              <option value="">Choose one</option>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </FormField>
          </div>
        </div>
        <FormField id="p-venue" label="Venue or meeting point" required value={values.venue} onChange={update('venue')} onBlur={blur('venue')} error={visible.venue} />
        <div className="row">
          <div className="col-6 col-md-4"><FormField id="p-date" label="Date" required type="date" min={todayInputValue()} value={values.date} onChange={update('date')} onBlur={blur('date')} error={visible.date} /></div>
          <div className="col-6 col-md-4"><FormField id="p-time" label="Start time" required type="time" value={values.time} onChange={update('time')} onBlur={blur('time')} error={visible.time} /></div>
          <div className="col-6 col-md-2"><FormField id="p-duration" label="Hours" required type="number" min="1" max="12" inputMode="numeric" value={values.durationHours} onChange={update('durationHours')} onBlur={blur('durationHours')} error={visible.durationHours} /></div>
          <div className="col-6 col-md-2"><FormField id="p-capacity" label="Volunteers" required type="number" min="1" max="500" inputMode="numeric" value={values.capacity} onChange={update('capacity')} onBlur={blur('capacity')} error={visible.capacity} /></div>
        </div>
        <FormField id="p-skill" label="Skill needed (optional)" as="select" value={values.skill} onChange={update('skill')}>
          <option value="">No special skill</option>
          {SKILLS.map((s) => <option key={s}>{s}</option>)}
        </FormField>
        <FormField id="p-desc" label="What will volunteers do?" required as="textarea" rows={4} hint={`${values.description.length} of 400 characters.`} value={values.description} onChange={update('description')} onBlur={blur('description')} error={visible.description} />
        <CheckField id="p-urgent" label="Mark as urgent (we need people within a few days)" checked={values.urgent} onChange={update('urgent')} />
        <CheckField id="p-smart" label="Turn on Smart Fill: accept a few extra sign-ups when volunteers are likely to no-show" checked={values.smartFill} onChange={update('smartFill')} />

        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
          {submitting ? (<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Posting...</>) : 'Post activity'}
        </button>
      </form>
    </div>
  );
}
