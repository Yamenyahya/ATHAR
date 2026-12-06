import { CAUSES, CITIES } from '../constants.js';

export const DEFAULT_FILTERS = { search: '', city: '', cause: '', skillOnly: false, urgentOnly: false, sort: 'soonest' };

/* Controlled filter form. It owns no state: the page passes values in and gets changes back. */
export default function FilterBar({ filters, onChange, onClear, hasFilters }) {
  const set = (name) => (e) => onChange({ ...filters, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <form className="filter-bar" role="search" aria-label="Filter activities" onSubmit={(e) => e.preventDefault()}>
      <div className="row g-3 align-items-end">
        <div className="col-12 col-lg-4">
          <label htmlFor="f-search" className="form-label">Search</label>
          <input id="f-search" type="search" className="form-control" placeholder="Activity, NGO or place" value={filters.search} onChange={set('search')} />
        </div>
        <div className="col-6 col-md-4 col-lg-2">
          <label htmlFor="f-city" className="form-label">City</label>
          <select id="f-city" className="form-select" value={filters.city} onChange={set('city')}>
            <option value="">All cities</option>
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="col-6 col-md-4 col-lg-2">
          <label htmlFor="f-cause" className="form-label">Cause</label>
          <select id="f-cause" className="form-select" value={filters.cause} onChange={set('cause')}>
            <option value="">All causes</option>
            {CAUSES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="col-12 col-md-4 col-lg-2">
          <label htmlFor="f-sort" className="form-label">Sort by</label>
          <select id="f-sort" className="form-select" value={filters.sort} onChange={set('sort')}>
            <option value="soonest">Soonest first</option>
            <option value="spots">Most spots left</option>
          </select>
        </div>
        <div className="col-12 col-lg-2 d-flex flex-wrap gap-3">
          <div className="form-check">
            <input id="f-skill" type="checkbox" className="form-check-input" checked={filters.skillOnly} onChange={set('skillOnly')} />
            <label htmlFor="f-skill" className="form-check-label">Skill-based</label>
          </div>
          <div className="form-check">
            <input id="f-urgent" type="checkbox" className="form-check-input" checked={filters.urgentOnly} onChange={set('urgentOnly')} />
            <label htmlFor="f-urgent" className="form-check-label">Urgent</label>
          </div>
        </div>
      </div>
      {hasFilters && (
        <button type="button" className="btn btn-link px-0 mt-2" onClick={onClear}>Clear all filters</button>
      )}
    </form>
  );
}
