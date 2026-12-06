import { Link } from 'react-router-dom';
import { opportunities } from '../api/endpoints.js';
import PageHeader from '../components/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import VerifiedBadge from '../components/VerifiedBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatTime } from '../utils/format.js';

export default function NgoDashboardPage() {
  usePageTitle('My organisation');
  const { user } = useAuth();
  const list = useAsync(() => opportunities.mine(), []);

  return (
    <>
      <PageHeader title={user.organization?.name || 'My organisation'} intro="Your activities, who has signed up, and whether you are likely to have enough people on the day." >
        {user.organization && <p className="mb-0"><VerifiedBadge verified={user.organization.verified} /></p>}
      </PageHeader>
      <div className="mb-3"><Link to="/post" className="btn btn-primary">Post a new activity</Link></div>
      {list.status === 'loading' && <LoadingState label="Loading your activities" />}
      {list.status === 'error' && <ErrorState title="We could not load your activities" onRetry={list.reload}>{list.error.message}</ErrorState>}
      {list.status === 'ready' && list.data.data.length === 0 && (
        <EmptyState title="You have not posted any activities yet" action={<Link to="/post" className="btn btn-primary btn-sm">Post your first activity</Link>}>Volunteers will see it on Discover straight away.</EmptyState>
      )}
      {list.status === 'ready' && list.data.data.length > 0 && (
        <div className="table-responsive">
          <table className="table align-middle org-table">
            <caption className="visually-hidden">Your activities</caption>
            <thead><tr><th scope="col">Activity</th><th scope="col">When</th><th scope="col" className="text-end">Confirmed</th><th scope="col" className="text-end">Waitlist</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {list.data.data.map((o) => (
                <tr key={o.id}>
                  <th scope="row" className="fw-semibold">{o.title}{o.smartFill && <span className="tag tag-smart ms-2">Smart Fill</span>}</th>
                  <td>{formatDate(o.startsAt)}, {formatTime(o.startsAt)}</td>
                  <td className="text-end">{o.confirmedCount} / {o.capacity}</td>
                  <td className="text-end">{o.waitlistCount}</td>
                  <td>{o.status}</td>
                  <td className="text-end"><Link to={`/ngo/activities/${o.id}`} className="btn btn-outline-primary btn-sm">Manage<span className="visually-hidden">: {o.title}</span></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
