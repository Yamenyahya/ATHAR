-- ATHAR database schema (PostgreSQL 14+).
-- Integrity rules live in the database (constraints, FKs, unique indexes) as well as in the API validation.

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL,
  password_hash  text NOT NULL,
  full_name      text NOT NULL CHECK (char_length(full_name) BETWEEN 3 AND 100),
  phone          text CHECK (phone IS NULL OR phone ~ '^(\+20|0020|0)?1[0125][0-9]{8}$'),
  role           text NOT NULL CHECK (role IN ('volunteer', 'ngo', 'admin')),
  city           text CHECK (city IS NULL OR city IN ('Cairo', 'Giza', 'Alexandria', 'Mansoura')),
  skills         text[] NOT NULL DEFAULT '{}',
  interests      text[] NOT NULL DEFAULT '{}',
  token_version  integer NOT NULL DEFAULT 0,          -- bumping this revokes every issued JWT (logout)
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

-- When a volunteer is free (hour-of-day ranges, Africa/Cairo time). Used by the matching engine.
CREATE TABLE availability_slots (
  id          serial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = Sunday
  start_hour  smallint NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  end_hour    smallint NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
  CHECK (end_hour > start_hour),
  UNIQUE (user_id, weekday, start_hour, end_hour)
);

CREATE TABLE organizations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 100),
  contact_email  text NOT NULL,
  city           text CHECK (city IS NULL OR city IN ('Cairo', 'Giza', 'Alexandria', 'Mansoura')),
  verified       boolean NOT NULL DEFAULT false,
  verified_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX organizations_name_lower_idx ON organizations (lower(name));

CREATE TABLE opportunities (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  title            text NOT NULL CHECK (char_length(title) BETWEEN 8 AND 120),
  description      text NOT NULL CHECK (char_length(description) BETWEEN 30 AND 1000),
  cause            text NOT NULL CHECK (cause IN ('Food', 'Education', 'Health', 'Environment', 'Community')),
  city             text NOT NULL CHECK (city IN ('Cairo', 'Giza', 'Alexandria', 'Mansoura')),
  mode             text NOT NULL DEFAULT 'On-site' CHECK (mode IN ('On-site', 'Online')),
  venue            text NOT NULL CHECK (char_length(venue) BETWEEN 5 AND 200),
  starts_at        timestamptz NOT NULL,
  duration_hours   smallint NOT NULL CHECK (duration_hours BETWEEN 1 AND 12),
  capacity         integer NOT NULL CHECK (capacity BETWEEN 1 AND 500),   -- volunteers the NGO needs on the day
  required_skills  text[] NOT NULL DEFAULT '{}',
  urgent           boolean NOT NULL DEFAULT false,
  smart_fill       boolean NOT NULL DEFAULT false,                        -- attendance-aware sign-up policy
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled', 'completed')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX opportunities_starts_at_idx ON opportunities (starts_at);
CREATE INDEX opportunities_org_idx ON opportunities (organization_id);

CREATE TABLE registrations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id  uuid NOT NULL REFERENCES opportunities (id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status          text NOT NULL CHECK (status IN ('confirmed', 'waitlisted', 'cancelled', 'attended', 'no_show')),
  transport       text CHECK (transport IN ('own', 'ride-share', 'public')),
  notes           text CHECK (notes IS NULL OR char_length(notes) <= 200),
  code            text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
-- A volunteer can hold only one live registration per activity (cancelled rows are history).
CREATE UNIQUE INDEX registrations_one_active_idx ON registrations (opportunity_id, user_id) WHERE status <> 'cancelled';
CREATE INDEX registrations_user_idx ON registrations (user_id);
CREATE INDEX registrations_opportunity_status_idx ON registrations (opportunity_id, status);

-- Audit trail: every automatic decision (accepted, waitlisted, promoted, ...) is recorded with its reason.
CREATE TABLE registration_events (
  id               bigserial PRIMARY KEY,
  registration_id  uuid NOT NULL REFERENCES registrations (id) ON DELETE CASCADE,
  event            text NOT NULL,
  detail           jsonb NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX registration_events_reg_idx ON registration_events (registration_id, id);
