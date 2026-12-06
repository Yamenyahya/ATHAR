import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/* Moves focus to the page title after navigation so keyboard and screen-reader users know the page changed. */
export default function PageHeader({ title, intro, children }) {
  const ref = useRef(null);
  const { key } = useLocation();
  useEffect(() => {
    /* 'default' is the first page load: leave focus at the top so the skip link is the first Tab stop. */
    if (key !== 'default') ref.current?.focus({ preventScroll: true });
  }, [title, key]);

  return (
    <header className="page-header mb-4">
      <h1 ref={ref} tabIndex={-1} className="display-6">
        {title}
      </h1>
      {intro && <p className="lead">{intro}</p>}
      {children}
    </header>
  );
}
