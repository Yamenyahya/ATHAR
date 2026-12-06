import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fieldErrors } from '../api/client.js';
import FormField from '../components/FormField.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import usePageTitle from '../hooks/usePageTitle.js';
import { firstError, isEmail, required } from '../utils/validators.js';

const HOME = { volunteer: '/', ngo: '/ngo', admin: '/admin' };
const ROLE_PAGES = [['/my-activities', 'volunteer'], ['/profile', 'volunteer'], ['/opportunities/', 'volunteer'], ['/ngo', 'ngo'], ['/post', 'ngo'], ['/admin', 'admin']];

/* After login, go back to the page that asked for it only if this role may open it; otherwise to the role's home. */
function landingFor(role, next) {
  if (next) {
    const rule = ROLE_PAGES.find(([prefix]) => next.startsWith(prefix));
    if (!rule || rule[1] === role) return next;
  }
  return HOME[role] || '/';
}

export default function LoginPage() {
  usePageTitle('Log in');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const errors = {
    email: firstError(required(values.email, 'Enter your email address.'), values.email && isEmail(values.email)),
    password: required(values.password, 'Enter your password.'),
  };
  const shown = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, touched[k] ? m : '']));
  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  async function submit(e) {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setFormError('');
    if (Object.values(errors).some(Boolean)) return;
    setSubmitting(true);
    try {
      const user = await login(values);
      navigate(landingFor(user.role, location.state?.next), { replace: true });
    } catch (err) {
      setFormError(Object.values(fieldErrors(err))[0] || err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="form-panel mx-auto">
      <PageHeader title="Log in" intro="Welcome back. Log in to join activities or manage your organisation." />
      {formError && <div className="alert alert-danger" role="alert">{formError}</div>}
      <form onSubmit={submit} noValidate>
        <FormField id="l-email" label="Email" required type="email" autoComplete="email" value={values.email} onChange={set('email')} onBlur={blur('email')} error={shown.email} />
        <FormField id="l-password" label="Password" required type="password" autoComplete="current-password" value={values.password} onChange={set('password')} onBlur={blur('password')} error={shown.password} />
        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
          {submitting ? (<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Logging in...</>) : 'Log in'}
        </button>
      </form>
      <p className="mt-3">New to ATHAR? <Link to="/register">Create an account</Link></p>
    </div>
  );
}
