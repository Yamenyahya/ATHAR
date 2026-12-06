import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fieldErrors } from '../api/client.js';
import FormField from '../components/FormField.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CITIES } from '../constants.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { firstError, isEmail, minLength, required } from '../utils/validators.js';

const passwordCheck = (v) =>
  v.length < 8 ? 'Use at least 8 characters.' : !/[A-Za-z]/.test(v) ? 'Include at least one letter.' : !/\d/.test(v) ? 'Include at least one number.' : v.length > 72 ? 'Use at most 72 characters.' : '';

export default function RegisterPage() {
  usePageTitle('Sign up');
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ role: 'volunteer', fullName: '', email: '', password: '', organizationName: '', city: '' });
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [formError, setFormError] = useState('');

  const errors = {
    fullName: firstError(required(values.fullName, 'Enter your full name.'), minLength(values.fullName, 3, 'Use at least 3 characters.')),
    email: firstError(required(values.email, 'Enter your email address.'), values.email && isEmail(values.email)),
    password: firstError(required(values.password, 'Choose a password.'), values.password && passwordCheck(values.password)),
    organizationName: values.role === 'ngo' ? firstError(required(values.organizationName, 'Enter your organisation name.'), minLength(values.organizationName, 3, 'Use at least 3 characters.')) : '',
  };
  const shown = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, serverErrors[k] || (touched[k] ? m : '')]));
  const set = (name) => (e) => { setServerErrors((s) => ({ ...s, [name]: '' })); setValues((v) => ({ ...v, [name]: e.target.value })); };
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  async function submit(e) {
    e.preventDefault();
    setTouched({ fullName: true, email: true, password: true, organizationName: true });
    setFormError('');
    if (Object.values(errors).some(Boolean)) return;
    setSubmitting(true);
    try {
      const body = { role: values.role, fullName: values.fullName.trim(), email: values.email.trim(), password: values.password, ...(values.city ? { city: values.city } : {}), ...(values.role === 'ngo' ? { organizationName: values.organizationName.trim() } : {}) };
      const user = await register(body);
      navigate(user.role === 'ngo' ? '/ngo' : '/profile', { replace: true });
    } catch (err) {
      const mapped = fieldErrors(err);
      if (err.code === 'EMAIL_TAKEN') mapped.email = err.message;
      if (err.code === 'ORG_NAME_TAKEN') mapped.organizationName = err.message;
      setServerErrors(mapped);
      setFormError(Object.keys(mapped).length ? 'Please fix the highlighted fields.' : err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="form-panel mx-auto">
      <PageHeader title="Create your account" intro="Volunteers join activities for free. Organisations post activities and see who is coming." />
      {formError && <div className="alert alert-danger" role="alert">{formError}</div>}
      <form onSubmit={submit} noValidate>
        <fieldset className="mb-3">
          <legend className="form-label fw-semibold fs-6">I am a</legend>
          {[['volunteer', 'Volunteer'], ['ngo', 'Organisation (NGO)']].map(([value, label]) => (
            <div className="form-check form-check-inline" key={value}>
              <input className="form-check-input" type="radio" name="role" id={`role-${value}`} value={value} checked={values.role === value} onChange={set('role')} />
              <label className="form-check-label" htmlFor={`role-${value}`}>{label}</label>
            </div>
          ))}
        </fieldset>
        <FormField id="r-name" label="Full name" required autoComplete="name" value={values.fullName} onChange={set('fullName')} onBlur={blur('fullName')} error={shown.fullName} />
        {values.role === 'ngo' && (
          <FormField id="r-org" label="Organisation name" required autoComplete="organization" value={values.organizationName} onChange={set('organizationName')} onBlur={blur('organizationName')} error={shown.organizationName} />
        )}
        <FormField id="r-email" label="Email" required type="email" autoComplete="email" value={values.email} onChange={set('email')} onBlur={blur('email')} error={shown.email} />
        <FormField id="r-password" label="Password" required type="password" autoComplete="new-password" hint="At least 8 characters with a letter and a number." value={values.password} onChange={set('password')} onBlur={blur('password')} error={shown.password} />
        <FormField id="r-city" label="City (optional)" as="select" value={values.city} onChange={set('city')}>
          <option value="">Choose a city</option>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </FormField>
        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
          {submitting ? (<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Creating account...</>) : 'Create account'}
        </button>
      </form>
      <p className="mt-3">Already have an account? <Link to="/login">Log in</Link></p>
    </div>
  );
}
