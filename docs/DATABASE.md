# Database design (PostgreSQL)

The schema is in `server/src/db/schema.sql` and is created by `npm run db:migrate` (also run automatically when the server starts on an empty database). Data persists in PostgreSQL across server restarts (see the restart test in `server/tests/api.test.js`).

## Entity relationship diagram

```mermaid
erDiagram
  users ||--o| organizations : "owns (NGO accounts)"
  organizations ||--o{ opportunities : posts
  users ||--o{ registrations : makes
  opportunities ||--o{ registrations : receives
  registrations ||--o{ registration_events : "audit trail"
  users ||--o{ availability_slots : "free hours"
```

## Tables

| Table | Identifier | Key columns and constraints |
| --- | --- | --- |
| `users` | `id uuid` (generated) | `email` (unique, case-insensitive index), `password_hash` (bcrypt), `full_name` 3-100 chars, `role` in (volunteer, ngo, admin), `phone` Egyptian mobile pattern, `city` from a fixed list, `skills[]`, `interests[]`, `token_version` (logout revokes tokens) |
| `availability_slots` | `id serial` | `user_id` FK (cascade), `weekday` 0-6, `start_hour` 0-23, `end_hour` 1-24 with `end_hour > start_hour`; unique per user and slot |
| `organizations` | `id uuid` | `owner_id` FK to users, **unique** (one organisation per NGO account), `name` unique (case-insensitive), `contact_email`, `verified`, `verified_at` |
| `opportunities` | `id uuid` | `organization_id` FK (cascade), `title` 8-120, `description` 30-1000, `cause` and `city` from fixed lists, `mode`, `venue`, `starts_at`, `duration_hours` 1-12, `capacity` 1-500, `required_skills[]`, `urgent`, `smart_fill`, `status` in (open, cancelled, completed) |
| `registrations` | `id uuid` | `opportunity_id` FK, `user_id` FK (both cascade), `status` in (confirmed, waitlisted, cancelled, attended, no_show), `transport` in (own, ride-share, public), `notes` max 200, `code` unique |
| `registration_events` | `id bigserial` | `registration_id` FK (cascade), `event`, `detail jsonb`, `created_at`: the audit trail of every automatic decision |

## Integrity rules

* **One live registration per volunteer per activity:** partial unique index `registrations_one_active_idx (opportunity_id, user_id) WHERE status <> 'cancelled'`.
* **No overbooking and no double-booking:** enforced in the registration transaction with row locks (`SELECT ... FOR UPDATE` on the volunteer, then the activity). Promotion uses `FOR UPDATE SKIP LOCKED` on volunteers so it can never deadlock with a join.
* **Overlap check:** a volunteer cannot hold two confirmed activities whose time ranges overlap (`starts_at < other_end AND other_start < end`); back-to-back activities are allowed.
* **Business rules in the API:** capacity cannot drop below the confirmed count; the time of an activity is locked once volunteers are confirmed; an activity with registrations cannot be deleted (cancel it instead, which cancels every registration and records why).
* **Referential integrity:** foreign keys everywhere; deleting a user or an organisation cascades to dependent rows.
* **Validation twice:** zod in the API for friendly messages, `CHECK` constraints in the database as the last line of defence (database errors are translated to 400/409 by the error handler).
