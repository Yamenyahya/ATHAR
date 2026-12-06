# Live demonstration script (about 8 minutes)

**Recorded version:** `docs/demo/ATHAR_Milestone2_Live_Demo.mp4` (3 min 22 s) is a real run of parts A to E below against the app, API and PostgreSQL, with captions. Every terminal line in it is real command output. It was made with `docs/demo/record-demo.mjs` (`node docs/demo/record-demo.mjs <repo folder> <output folder>`, needs PostgreSQL running, a filled-in `server/.env`, installed dependencies and Playwright).

Preparation: `cd server && npm run db:reset && npm start`, then `cd client && npm run dev`. Open http://localhost:5173. Use only the demo accounts (password `Demo-Pass-123`).

## A. Successful workflow (volunteer)
1. Log in as `vol13@athar.test`. On **Discover**, point at "Recommended for you": each card shows a match percentage and the reasons.
2. Open **My profile**, add a free slot (Friday 08:00 to 16:00), save. Return to Discover: the ranking changes.
3. Open "Pack 3,000 meal boxes", press **Join the waitlist** (the card shows 10 of 10 places taken). Submit the empty form to show **validation** (error summary), then fill it in and confirm.
4. The result says **You are signed up** with the Smart Fill explanation: the confirmed volunteers are unlikely to all turn up, so ATHAR accepted an extra sign-up.
5. **My activities > Why this status?** shows the stored audit trail. Cancel the place, then reload the page: the change is in the database.

## B. Same data from the other side (NGO), plus persistence
1. Log out, log in as `ngo1@athar.test`. **My organisation** lists the NGO's own activities.
2. **Manage** the meal-box activity: the chart shows the probability of each possible turnout, the chance of having enough people and the advice. Change the capacity and watch the forecast move.
3. **Post an activity**: submit empty (rejected with messages), then valid. Open it, delete it (allowed because nobody signed up).
4. Stop the API (Ctrl+C), start it again (`npm start`), refresh: everything is still there (**persistence across restarts**).

## C. Rejected invalid request
* In the UI: the empty forms above. At API level (terminal):
  `curl -s -X POST localhost:3001/api/auth/register -H "Content-Type: application/json" -d '{"email":"nope","password":"x","fullName":"A","role":"volunteer"}'` returns **400** with a list of field errors and no stack trace.

## D. Unauthorized access attempts
1. Logged out, open http://localhost:5173/my-activities: redirected to login. `curl -i localhost:3001/api/registrations/me` returns **401**.
2. Logged in as a volunteer, open http://localhost:5173/ngo: "This page is for ngo accounts". `curl` with a volunteer cookie to `POST /api/opportunities` returns **403**.
3. As `ngo1`, try to edit another organisation's activity (Postman collection, folder 4): **403**.

## E. Proof of correctness (show the terminal)
* `npm test` in `server/`: 47 passing, including "40 volunteers racing for 10 spots: exactly 10 confirmed, 30 waitlisted".
* `npm run eval:matching` and `npm run eval:fill`: tables with baselines.
* Newman: 31 requests, 38 assertions, 0 failures.
