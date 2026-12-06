import { useState } from 'react';
import { organizations } from '../api/endpoints.js';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import VerifiedBadge from '../components/VerifiedBadge.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate } from '../utils/format.js';

/* Admin area: the ATHAR team checks each organisation's documents, then marks it verified here. */
export default function AdminPage() {
  usePageTitle('Admin: organisations');
  const list = useAsync(() => organizations.list(), []);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function setVerified(org, verified) {
    setBusyId(org.id); setMessage(''); setError('');
    try {
      await organizations.verify(org.id, verified);
      setMessage(verified ? `${org.name} is now verified. Its activities show the verified badge and rank higher.` : `${org.name} is no longer verified.`);
      list.reload();
    } catch (err) { setError(err.message); } finally { setBusyId(null); }
  }

  const rows = list.status === 'ready' ? list.data.data : [];
  const pending = rows.filter((o) => !o.verified).length;

  return (
    <>
      <PageHeader title="Organisations" intro="Verify an organisation after checking its registration documents. Verified NGOs get a badge and rank higher in volunteers’ recommendations." />
      {message && <div className="alert alert-success" role="status">{message}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {list.status === 'loading' && <LoadingState label="Loading organisations" />}
      {list.status === 'error' && <ErrorState title="We could not load the organisations" onRetry={list.reload}>{list.error.message}</ErrorState>}
      {list.status === 'ready' && rows.length === 0 && <EmptyState title="No organisations yet">Organisations appear here when an NGO creates an account.</EmptyState>}
      {list.status === 'ready' && rows.length > 0 && (
        <>
          <p className="text-muted">{rows.length} organisations, {pending} waiting for verification.</p>
          <div className="table-responsive">
            <table className="table align-middle org-table table-stack">
              <caption className="visually-hidden">All organisations</caption>
              <thead><tr><th scope="col">Organisation</th><th scope="col">Owner</th><th scope="col">City</th><th scope="col" className="text-end">Activities</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <th scope="row" className="fw-semibold">{o.name}<div className="small text-muted fw-normal">{o.contactEmail}</div></th>
                    <td data-label="Owner">{o.owner.name}<div className="small text-muted">{o.owner.email}</div></td>
                    <td data-label="City">{o.city || 'Not set'}</td>
                    <td data-label="Activities" className="text-end">{o.activityCount} ({o.upcomingCount} upcoming)</td>
                    <td data-label="Status"><VerifiedBadge verified={o.verified} />{o.verified && o.verifiedAt && <div className="small text-muted">since {formatDate(o.verifiedAt)}</div>}</td>
                    <td className="text-end stack-actions">
                      {o.verified ? (
                        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busyId === o.id} onClick={() => setVerified(o, false)}>Remove verification<span className="visually-hidden">: {o.name}</span></button>
                      ) : (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyId === o.id} onClick={() => setVerified(o, true)}>Verify<span className="visually-hidden">: {o.name}</span></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
