# ATHAR (أثر): volunteering made easy

ATHAR connects volunteers in Egypt with verified NGO activities, and helps NGOs fill those activities reliably.
Course project, **Milestone 2** (Phase 3 backend and database, Phase 4 advanced feature).

**Live website:** https://athar-production-1e6080ba.up.railway.app
Log in with a demo account below, for example `vol13@athar.test` (volunteer) or `ngo1@athar.test` (NGO), password `Demo-Pass-123`.
All links in one place: [LINKS.md](LINKS.md). Slides: [docs/slides/ATHAR_Milestone2_Slides.pdf](docs/slides/ATHAR_Milestone2_Slides.pdf).
Hosted on Railway's free trial: if the first page is slow, the service is starting up; if the link stops working, run it locally with the steps below.

| Part | Technology |
| --- | --- |
| Frontend (`client/`) | React 18, React Router 6, Bootstrap 5, Vite |
| Backend (`server/`) | Node.js, Express 5, `pg` (parameterised SQL), zod validation |
| Database | PostgreSQL 14+ (tested on 16) |
| Auth | JWT in an httpOnly cookie, bcrypt password hashes, role and ownership checks |
| Advanced feature | **Smart Fill**: conflict-free booking, attendance-aware sign-ups, explainable recommendations |
| Assistant | **Ask Athar**: built-in chat agent (English and Egyptian Arabic) that finds, books, cancels and saves preferences after the user confirms; forecasts for NGOs. No outside AI service or API key |

**What each user can do**
* **Visitor:** browse and search activities (text, city, cause, urgent, skill-based, sort), open an activity, sign up.
* **Volunteer:** profile with skills, causes and weekly free hours; ranked recommendations with reasons; join (confirmed or waitlisted, with the reason); edit transport and note; see why a status was given; cancel.
* **NGO:** dashboard of own activities; post, edit details, change capacity, switch Smart Fill, cancel or delete; attendance forecast; roster with reliability; record attendance after the start and mark the activity completed; edit organisation details.
* **Admin:** list every organisation with its owner and activity counts; verify or remove verification.
* **Everyone:** the **Ask Athar** button on every page opens the assistant (section 5).

## 1. Quick start

Requirements: Node.js 20+, and PostgreSQL 14+ (or Docker for the included `docker-compose.yml`).

```bash
# 1. Database (choose one)
docker compose up -d                       # easiest: starts PostgreSQL on port 5432
#    or create a database and user yourself, then edit DATABASE_URL below

# 2. Backend
cd server
cp .env.example .env                       # then edit .env: DATABASE_URL and a long random JWT_SECRET
npm install
npm run db:reset                           # creates the tables and loads demo data
npm start                                  # API on http://localhost:3001

# 3. Frontend (new terminal)
cd client
npm install
npm run dev                                # app on http://localhost:5173 (proxies /api to the backend)
```

Generate a JWT secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### Demo accounts (invented data, one shared password)

Password for all: `Demo-Pass-123` (the seed is for development and the demo only).

| Role | Email | Notes |
| --- | --- | --- |
| Volunteer | `vol13@athar.test`, `vol14@athar.test` | brand-new volunteers (no attendance history) |
| Volunteer | `vol01@athar.test` ... `vol12@athar.test` | reliable, average and flaky attendance histories |
| NGO | `ngo1@athar.test` (verified), `ngo2@athar.test`, `ngo3@athar.test` | each owns one organisation; `ngo1` has yesterday's activity waiting for attendance |
| Admin | `admin@athar.test` | opens the Admin page and verifies organisations |

## 2. Tests and evidence

```bash
cd server
npm test              # 85 automated tests (API, authorization, validation, persistence, concurrency, engines, admin, editing, deployment, assistant)
npm run eval:matching # ranking evaluation vs baselines (writes a Markdown table to stdout)
npm run eval:fill     # Monte Carlo comparison of sign-up policies
npm run eval:assistant # assistant language understanding vs a keyword baseline (116 labelled messages)
npm run measure:latency # response times under stated conditions (API must be running)
```

* Tests use a **separate database** (`athar_test`, set by `TEST_DATABASE_URL` or the default in `tests/helpers.js`) and refuse to run if the database name does not contain "test", because they reset the schema. Create it once: `createdb athar_test`.
* **API collection:** `docs/ATHAR.postman_collection.json` (import into Postman, or `npx newman run docs/ATHAR.postman_collection.json`). Run `npm run db:reset` and `npm start` first. Last run: 31 requests, 38 assertions, 0 failures (`docs/evidence/newman-results.txt`).
* **Browser end-to-end:** `e2e/run.mjs` (Playwright, 25 checks across register, login, join, Smart Fill, NGO management). Last run: `docs/evidence/e2e-results.txt`.
* **Full click-through:** `e2e/full-flow.mjs` (27 checks: every feature as visitor, new volunteer, new NGO, demo NGO, admin, and on a phone). Last run: `docs/evidence/full-flow-results.txt`.
* **Site audit:** `e2e/audit.mjs` visits every page as all four roles at desktop and phone width and reports console errors, failed requests, dead links and sideways scrolling. It only reads, so it is safe on the live site. Last run: `docs/evidence/audit-results.txt`.
* **Assistant click-through:** `e2e/assistant-flow.mjs` (16 checks: visitor search and login hand-over, volunteer sign-up and cancel from the chat with the page updating by itself, Arabic, NGO forecast, phone layout, keyboard). Last run: `docs/evidence/assistant-flow-results.txt`.
* All four take `CLIENT_URL` (for example `CLIENT_URL=http://localhost:5173 node e2e/full-flow.mjs`).
* **Software Design Document (final, Milestone 2):** `docs/ATHAR_SDD_v2.pdf` (requirements, architecture, ER diagram, API, algorithms, 22 documented test cases, measured performance). Source: `docs/sdd-source/`.
* **Recorded live demo:** `docs/demo/ATHAR_Milestone2_Live_Demo.mp4` (successful workflow, rejected invalid requests, unauthorized attempts, Smart Fill edge cases, persistence across a restart, tests).
* **API specification:** `docs/API.md` (methods, routes, auth, bodies, real example responses, error format). **Database:** `docs/DATABASE.md`. **Live demo script:** `docs/DEMO.md`.

## 3. Security and reliability checklist (assignment requirements)

| Requirement | Where |
| --- | --- |
| Secrets in environment variables, `.env.example` with placeholders, nothing committed | `server/.env.example`, `.gitignore`, `server/src/config.js` (refuses to start with a missing or weak `JWT_SECRET`) |
| Password hashing | bcrypt (`server/src/routes/auth.js`); plain passwords are never stored, returned or logged |
| JWT / session, expiry, logout | httpOnly cookie, 2 h expiry (`JWT_EXPIRES_IN_SECONDS`); logout bumps `token_version`, revoking every token of that user |
| Authorization and record ownership | `requireRole` middleware plus ownership checks in services (`loadOwned`, registration ownership) |
| Parameterised queries | every query uses `$1, $2...`; search text is escaped and bound (injection test in `tests/api.test.js`) |
| Server-side validation and status codes | zod schemas (`validate` middleware) plus database `CHECK` constraints; 400/401/403/404/409 |
| Central error handling, no stack traces | `server/src/middleware/errorHandler.js`; 500 responses are generic, stacks only in the server log |
| Request logging without secrets | `server/src/middleware/requestLogger.js` logs method, path (no query string), status, duration, user id only |
| CORS limited to the frontend origin | `server/src/app.js` (`FRONTEND_ORIGIN`, no wildcard) plus an `Origin` guard on cookie-authenticated writes |
| Other hardening | `helmet` headers, JSON body limit, login/register rate limit, `Cache-Control: no-store` on the API |

### Live demo deployment (Railway, current)
* The live website above runs on **Railway** (trial plan, no credit card): one service built from this repository with `railway.json` (`npm run build`, then `npm start` from the root `package.json`) plus a Railway PostgreSQL database.
* Service variables: `NODE_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, a random `JWT_SECRET` (set in Railway only), `COOKIE_SECURE=true`, `CLIENT_DIST=../client/dist`, `TRUST_PROXY=1`, `SEED_DEMO_DATA=true`, `PORT=8080`. The allowed origin comes from `RAILWAY_PUBLIC_DOMAIN`.

### Alternative: Render
* `render.yaml` deploys the whole app as **one web service plus a free PostgreSQL database**: the Express API also serves the built React app (`CLIENT_DIST`), so the site and the API share one HTTPS origin, cookies stay first-party and CORS is limited to that origin (`RENDER_EXTERNAL_URL`).
* Deploy: Render › New › Blueprint › this repository › Apply (Render may ask for a card to verify the account). `JWT_SECRET` is generated by Render; no secret is in the repository.
* On first start `src/db/seed-if-empty.js` creates the tables and loads the invented demo accounts once (password `Demo-Pass-123`, for this demo only).
* Free plan limits: the service sleeps after 15 minutes without visitors and takes about a minute to wake up; the free database expires after 30 days.

### Deployment notes
* Production over HTTPS: `NODE_ENV=production`, `COOKIE_SECURE=true`. If the frontend and API are on different sites, use `COOKIE_SAMESITE=none` (requires secure cookies), set `FRONTEND_ORIGIN` to the exact frontend URL, and build the client with `VITE_API_URL` pointing at the API.
* Do not run `npm run db:seed` in production (shared demo password).

## 4. Smart Fill in one page

1. **Conflict-free booking.** Joining runs in one transaction that locks the volunteer row and then the activity row. Forty simultaneous requests for ten places produce exactly ten confirmed and thirty waitlisted; one volunteer racing for two overlapping activities gets exactly one (see `server/tests/concurrency.test.js`).
2. **Automatic waitlist with audit trail.** A cancellation promotes the next waitlisted volunteer who has no clash; every decision is stored in `registration_events` with its reason.
3. **Attendance-aware sign-ups.** Each volunteer has an estimated show-up probability `(attended + 7) / (attended + no_show + 10)`. With Smart Fill on, ATHAR keeps accepting sign-ups past capacity only while the probability that at least `capacity` people turn up is below 90%, and never above 125% of capacity. The NGO sees the forecast (distribution chart, expected shortfall, advice).
4. **Explainable recommendations.** Six weighted criteria (skill, availability, location, cause, urgency, trust) with reasons shown to the volunteer. Evaluated against baselines in `docs/evidence/`.

## 5. The ATHAR assistant ("Ask Athar")

A chat agent built into the app (`server/src/assistant/`, `client/src/components/AssistantWidget.jsx`), reached through `POST /api/assistant/message`.

* **Understanding** (`nlu.js`, `lexicon.js`): normalises English and Egyptian Arabic (letter variants, diacritics, Arabic digits), finds cities and districts, causes, skills (professions count: "nurse" means Medical), days, Egypt's Friday-Saturday weekend, relative dates in Cairo time, times of day and explicit hours ("after 5pm", "10 to 2"), online or in person, urgency, transport and "the second one". Longer words tolerate typos. Intents are scored from weighted phrases (`intent.js`).
* **Acting** (`agent.js`): searches with the same match score as Recommendations, loosens the wishes it cannot meet and says which; refines the last search or starts a new one; signs up, cancels and saves preferences through the same services and transactions as the rest of the API; explains confirmed or waitlisted decisions from the audit trail; gives NGOs the Smart Fill forecast of their own activities; lists organisations to verify for admins.
* **Safety:** every change needs an explicit "yes"; actions always use the signed-in user from the session, never ids the browser could fake (a forged "cancel" of someone else's registration is refused, see the tests); the conversation state sent by the browser is validated by a strict schema; 40 messages a minute per address; no outside service sees the messages.
* **Evaluation** (`npm run eval:assistant`, `docs/evidence/assistant-evaluation.md`): 116 messages written by the team, including typos and Arabic: 97.4% fully correct against 27.6% for a keyword baseline. The set was written by the same team as the vocabulary, so this is a regression check, not a measure on real users.

## 6. Project layout

```
client/   React app (pages, components, API layer)
server/   Express API, SQL schema, seed, services (matching, attendance), tests, evaluation scripts
docs/     ATHAR_SDD_v2.pdf, API.md, DATABASE.md, DEMO.md, Postman collection, evidence/ (results, latency, screenshots)
e2e/      browser end-to-end scripts (run, full-flow, assistant-flow, audit)
```
