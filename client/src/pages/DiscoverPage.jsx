import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { opportunities, recommendations } from '../api/endpoints.js';
import FilterBar, { DEFAULT_FILTERS } from '../components/FilterBar.jsx';
import OpportunityCard from '../components/OpportunityCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import SpotsMeter from '../components/SpotsMeter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusMessage.jsx';
import WhyMatch from '../components/WhyMatch.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import useAsync from '../hooks/useAsync.js';
import usePageTitle from '../hooks/usePageTitle.js';
import { formatDate, formatTime } from '../utils/format.js';

export default function DiscoverPage() {
  usePageTitle('Discover');
  const { user } = useAuth();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [search, setSearch] = useState('');

  /* Wait a moment after typing before asking the server. */
  useEffect(() => {
    const t = setTimeout(() => setSearch(filters.search.trim()), 300);
    return () => clearTimeout(t);
  }, [filters.search]);

  const list = useAsync(
    () => opportunities.list({ q: search, city: filters.city, cause: filters.cause, urgent: filters.urgentOnly, skillBased: filters.skillOnly, limit: 100 }),
    [search, filters.city, filters.cause, filters.urgentOnly, filters.skillOnly],
  );
  const recs = useAsync(() => (user?.role === 'volunteer' ? recommendations.list(3) : Promise.resolve(null)), [user?.id, user?.role]);

  const hasFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);
  const results = useMemo(() => {
    const data = [...(list.data?.data || [])];
    if (filters.sort === 'spots') data.sort((a, b) => b.spotsLeft - a.spotsLeft);
    return data;
  }, [list.data, filters.sort]);

  const urgent = useMemo(
    () => (list.data?.data || []).filter((o) => o.urgent && o.spotsLeft > 0).sort((a, b) => a.spotsLeft / a.capacity - b.spotsLeft / b.capacity)[0],
    [list.data],
  );

  return (
    <>
      <section className="hero mb-4" aria-label="Introduction">
        <div className="row g-4 align-items-center">
          <div className="col-lg-7">
            <PageHeader title="Volunteering that fits your week" intro="Find verified activities by city, date and skill, and see exactly how many spots are left before you commit." />
            {!user && <Link to="/register" className="btn btn-primary">Create a free account</Link>}
          </div>
          {list.status === 'ready' && urgent && (
            <div className="col-lg-5">
              <aside className="urgent-card" aria-labelledby="urgent-heading">
                <h2 id="urgent-heading" className="h6 mb-2">Needs people soonest</h2>
                <p className="urgent-title">{urgent.title}</p>
                <p className="small mb-3">{formatDate(urgent.startsAt)}, {formatTime(urgent.startsAt)} &middot; {urgent.city}</p>
                <SpotsMeter capacity={urgent.capacity} filled={urgent.confirmedCount} label="Spots filled for the most urgent activity" />
                <Link to={`/opportunities/${urgent.id}`} className="btn btn-light btn-sm mt-3">Help fill the last {urgent.spotsLeft} spots</Link>
              </aside>
            </div>
          )}
        </div>
      </section>

      {user?.role === 'volunteer' && recs.status === 'ready' && recs.data?.data.length > 0 && (
        <section aria-labelledby="rec-heading" className="mb-5">
          <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2 mb-3">
            <h2 id="rec-heading" className="h4 mb-0">Recommended for you</h2>
            {!recs.data.profileComplete && <Link to="/profile" className="small">Complete your profile for better matches</Link>}
          </div>
          <div className="row g-4">
            {recs.data.data.map((r) => (
              <div key={r.opportunity.id} className="col-12 col-md-6 col-xl-4">
                <OpportunityCard opportunity={r.opportunity}><WhyMatch score={r.score} reasons={r.reasons} waitlist={r.waitlist} /></OpportunityCard>
              </div>
            ))}
          </div>
        </section>
      )}

      <FilterBar filters={filters} onChange={setFilters} onClear={() => setFilters(DEFAULT_FILTERS)} hasFilters={hasFilters} />

      <section aria-labelledby="results-heading" className="mt-4">
        <h2 id="results-heading" className="h5 mb-3">All activities</h2>
        {list.status === 'loading' && <LoadingState />}
        {list.status === 'error' && <ErrorState title="We could not load activities" onRetry={list.reload}>{list.error.message}</ErrorState>}
        {list.status === 'ready' && (
          <>
            <p className="text-muted small" aria-live="polite">Showing {results.length} of {list.data.meta.total} activities</p>
            {results.length === 0 ? (
              <EmptyState title="No activities match these filters" action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear all filters</button>}>
                Try a different city or remove the skill-based and urgent filters.
              </EmptyState>
            ) : (
              <div className="row g-4">
                {results.map((o) => <div key={o.id} className="col-12 col-md-6 col-xl-4"><OpportunityCard opportunity={o} /></div>)}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
