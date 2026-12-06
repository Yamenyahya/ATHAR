import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const close = () => setOpen(false);

  const links = [{ to: '/', label: 'Discover', end: true }];
  if (user?.role === 'volunteer') links.push({ to: '/my-activities', label: 'My activities' }, { to: '/profile', label: 'My profile' });
  if (user?.role === 'ngo') links.push({ to: '/ngo', label: 'My organisation' }, { to: '/post', label: 'Post an activity' });
  if (user?.role === 'admin') links.push({ to: '/admin', label: 'Admin' });
  links.push({ to: '/about', label: 'About' });

  return (
    <header className="site-header">
      <nav className="navbar navbar-expand-lg container" aria-label="Main navigation">
        <Link className="navbar-brand brand" to="/" onClick={close}>
          <span className="brand-ar" lang="ar">أثر</span>
          <span className="brand-en">ATHAR</span>
        </Link>
        <button className="navbar-toggler" type="button" aria-controls="main-menu" aria-expanded={open} aria-label="Toggle menu" onClick={() => setOpen((v) => !v)}>
          <span className="navbar-toggler-icon" />
        </button>
        <div id="main-menu" className={`collapse navbar-collapse${open ? ' show' : ''}`}>
          <ul className="navbar-nav ms-auto gap-lg-1 align-items-lg-center">
            {links.map((l) => (
              <li className="nav-item" key={l.to}>
                <NavLink to={l.to} end={l.end} className="nav-link" onClick={close}>{l.label}</NavLink>
              </li>
            ))}
            {user ? (
              <li className="nav-item d-flex align-items-center gap-2 ms-lg-2">
                <span className="small text-muted" aria-label={`Signed in as ${user.fullName}`}>{user.fullName.split(' ')[0]}</span>
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={async () => { close(); await logout(); navigate('/'); }}>Log out</button>
              </li>
            ) : (
              <li className="nav-item d-flex gap-2 ms-lg-2">
                <NavLink to="/login" className="btn btn-outline-primary btn-sm" onClick={close}>Log in</NavLink>
                <NavLink to="/register" className="btn btn-primary btn-sm" onClick={close}>Sign up</NavLink>
              </li>
            )}
          </ul>
        </div>
      </nav>
    </header>
  );
}
