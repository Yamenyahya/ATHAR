# ATHAR client (Milestone 2)

React frontend connected to the Express/PostgreSQL API in `../server`. See the root `README.md` for full setup.

```bash
npm install
npm run dev        # http://localhost:5173 (Vite proxies /api to http://localhost:3001)
npm run build      # production build into dist/
```

Pinned versions are in `package.json`: React 18.3.1, React Router 6.28.0, Bootstrap 5.3.3 (CSS only), Vite 5.4.11.
In production set `VITE_API_URL` (see `.env.example`) to the public API URL.

## Routes

| Path | Page | Who |
| --- | --- | --- |
| `/` | Discover: filters, urgent card, "Recommended for you" with reasons | everyone |
| `/opportunities/:id`, `/opportunities/:id/join` | Activity details, join form (confirmed or waitlisted outcome) | everyone / volunteers |
| `/login`, `/register` | Authentication | everyone |
| `/my-activities`, `/profile` | Registrations with audit trail; skills, interests, free hours | volunteers |
| `/ngo`, `/ngo/activities/:id`, `/post` | Organisation dashboard; Smart Fill forecast, roster, attendance; post an activity | NGOs |
| `/about`, `*` | About, 404 | everyone |

## Structure

* `src/api/` fetch wrapper (httpOnly cookie, `credentials: 'include'`) and endpoint functions
* `src/context/AuthContext.jsx` session state; `components/RequireRole.jsx` route guard
* `src/components/` reusable UI (OpportunityCard, FilterBar, SpotsMeter, WhyMatch, AttendanceChart, FormField, ErrorSummary, status messages)
* `src/pages/` one file per route; `src/hooks/useAsync.js` loading/error handling

Forms use controlled inputs with client validation, and show server validation errors per field. The JWT is stored in an httpOnly cookie and is never readable by JavaScript.
