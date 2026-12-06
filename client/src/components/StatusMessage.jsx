import { AlertIcon } from './Icons.jsx';

/* Loading, empty and error states share one component so they look and behave consistently. */
export function LoadingState({ label = 'Loading activities' }) {
  return (
    <div className="status-box" role="status" aria-live="polite">
      <div className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
      <span>{label}...</span>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="status-box status-empty">
      <h2 className="h5">{title}</h2>
      <p className="mb-3">{children}</p>
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', children, onRetry }) {
  return (
    <div className="status-box status-error" role="alert">
      <h2 className="h5 d-flex align-items-center gap-2">
        <AlertIcon /> {title}
      </h2>
      <p className="mb-3">{children}</p>
      {onRetry && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
