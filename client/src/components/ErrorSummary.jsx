import { forwardRef } from 'react';

/* Lists every problem at the top of a form. Each item links to its field. */
const ErrorSummary = forwardRef(function ErrorSummary({ errors, fieldIds }, ref) {
  const entries = Object.entries(errors).filter(([, message]) => message);
  if (entries.length === 0) return null;

  return (
    <div ref={ref} tabIndex={-1} className="alert alert-danger" role="alert">
      <h2 className="h6 alert-heading">Please fix {entries.length === 1 ? '1 problem' : `${entries.length} problems`}</h2>
      <ul className="mb-0">
        {entries.map(([name, message]) => (
          <li key={name}>
            <a href={`#${fieldIds[name]}`} onClick={(e) => { e.preventDefault(); document.getElementById(fieldIds[name])?.focus(); }}>
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
});

export default ErrorSummary;
