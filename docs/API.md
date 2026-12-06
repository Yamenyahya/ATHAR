# ATHAR API specification (Milestone 2)

Base URL (development): `http://localhost:3001`. All bodies are JSON. Every response has an `X-Request-Id` header.
Generated from a live run by `server/scripts/generate-api-docs.mjs`, so the examples are real responses (long values shortened).

## Authentication, expiry and logout

* Login and registration set a **JWT in an httpOnly cookie** named `athar_token` (HS256, signed with `JWT_SECRET`). JavaScript cannot read it.
* The token is also accepted as `Authorization: Bearer <token>` for API tools.
* **Expiry:** tokens last `JWT_EXPIRES_IN_SECONDS` (default 2 hours). After that the API answers `401` and the user must log in again.
* **Logout:** `POST /api/auth/logout` clears the cookie **and** increments `users.token_version`. Every token carries the version it was issued with, so all older tokens of that user stop working immediately, even if copied elsewhere.
* Passwords are stored only as **bcrypt** hashes. Password rules: 8 to 72 characters with a letter and a number.
* Authorization: three roles (`volunteer`, `ngo`, `admin`). Ownership is enforced in the service layer: an NGO can only change its own activities and rosters; a volunteer can only read or cancel their own registrations.
* CORS allows only `FRONTEND_ORIGIN`. Cookie-authenticated writes from any other `Origin` are rejected with 403.

## Error format

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some values are missing or invalid.", "details": [ { "field": "capacity", "message": "..." } ], "requestId": "..." } }
```

| Status | Meaning |
| --- | --- |
| 400 | Validation failed (`details` lists each field), malformed JSON or id |
| 401 | Not signed in, token expired or revoked, wrong credentials |
| 403 | Signed in but not allowed (wrong role, not the owner, wrong origin) |
| 404 | Not found |
| 409 | Business rule conflict (`TIME_CONFLICT`, `ALREADY_REGISTERED`, `ACTIVITY_CLOSED`, `HAS_REGISTRATIONS`, `CAPACITY_BELOW_CONFIRMED`, `TIME_LOCKED`, `EMAIL_TAKEN`...) |
| 429 | Too many login or registration attempts |
| 500 | Unexpected error. The body is generic; details (including stack) are only in the server log |

## The four required business endpoints (full CRUD on activities)

| C | R | U | D |
| --- | --- | --- | --- |
| POST /api/opportunities | GET /api/opportunities and GET /api/opportunities/:id | PATCH /api/opportunities/:id | DELETE /api/opportunities/:id |

Registrations (join, list, edit, cancel), the profile, the organisation and the two advanced-feature endpoints are additional business endpoints. Authentication endpoints are separate.

## Endpoint table

| Group | Method | Route | Purpose | Auth | Request body |
| --- | --- | --- | --- | --- | --- |
| Auth | POST | `/api/auth/register` | Create a volunteer or NGO account (NGO also creates its organisation). Sets the session cookie. | None | `{ email, password, fullName, role: "volunteer"|"ngo", organizationName? (required for ngo), city? }` |
| Auth | POST | `/api/auth/login` | Log in. Sets an httpOnly JWT cookie. | None | `{ email, password }` |
| Auth | POST | `/api/auth/logout` | Log out and revoke every token of this user (token_version + 1). | Any user | none |
| Auth | GET | `/api/auth/me` | The signed-in user (401 when not signed in). | Any user | none |
| Auth | GET | `/api/auth/session` | Like /me but answers `{ "user": null }` with 200 when nobody is signed in (used by the React app on start-up). | Optional | none |
| Profile | GET | `/api/profile` | Volunteer profile, free hours and estimated reliability. | Volunteer | none |
| Profile | PATCH | `/api/profile` | Update profile fields and replace free-hour slots (weekday 0 = Sunday, Cairo time). | Volunteer | `{ fullName?, phone?, city?, skills?, interests?, availability?: [{ weekday, startHour, endHour }] }` |
| Organisation | GET | `/api/organizations/me` | The NGO user's organisation. | NGO | none |
| Organisation | PATCH | `/api/organizations/me` | Edit organisation name, contact email or city. | NGO | `{ name?, contactEmail?, city? }` |
| Organisation | GET | `/api/organizations` | Every organisation with its owner and activity counts, unverified first (admin review page). | Admin | none |
| Organisation | PATCH | `/api/organizations/:id/verify` | Mark an organisation verified or not (manual document check). | Admin | `{ verified: boolean }` |
| Activities (CRUD) | GET | `/api/opportunities` | **READ (list).** Open future activities. Query: `q, city, cause, urgent, skillBased, includePast, limit (1-100), offset`. | Public | none |
| Activities (CRUD) | GET | `/api/opportunities/:id` | **READ (one).** | Public | none |
| Activities (CRUD) | POST | `/api/opportunities` | **CREATE.** Post an activity for the NGO's organisation. | NGO | `{ title, description, cause, city, mode?, venue, startsAt (future ISO), durationHours 1-12, capacity 1-500, requiredSkills?, urgent?, smartFill? }` |
| Activities (CRUD) | PATCH | `/api/opportunities/:id` | **UPDATE.** Edit own activity. Rules: capacity cannot drop below confirmed volunteers; time is locked once volunteers are confirmed; only the fields sent are changed (others keep their values); `status: "cancelled"` cancels every registration; `status: "completed"` is allowed only after the start time; cancelled and completed activities are final (409 `ACTIVITY_CLOSED`); raising capacity promotes the waitlist. | NGO (owner) | any subset of the create fields plus `status` |
| Activities (CRUD) | DELETE | `/api/opportunities/:id` | **DELETE.** Only when nobody has registered (otherwise 409 `HAS_REGISTRATIONS`: cancel instead). | NGO (owner) | none |
| Activities | GET | `/api/opportunities/mine` | All activities of the NGO's organisation, any status. | NGO | none |
| Registrations | POST | `/api/opportunities/:id/registrations` | Join. Runs in one transaction with row locks: no overbooking, no double-booking. Result is `confirmed` or `waitlisted`, with the reason (Smart Fill policy). | Volunteer | `{ transport?: "own"|"ride-share"|"public", notes? (max 200) }` |
| Registrations | GET | `/api/registrations/me` | My registrations with activity details and waitlist position. | Volunteer | none |
| Registrations | PATCH | `/api/registrations/:id` | Volunteer: edit own `notes`/`transport`. NGO owner: record attendance `status: "attended"|"no_show"` (only after the activity started). | Volunteer (own) / NGO (owner) | `{ transport?, notes?, status? }` |
| Registrations | DELETE | `/api/registrations/:id` | Cancel my registration; the next waitlisted volunteer is promoted automatically. | Volunteer (own) | none |
| Registrations | GET | `/api/registrations/:id/events` | Audit trail of automatic decisions for one registration. | Volunteer (own) / NGO (owner) | none |
| Registrations | GET | `/api/opportunities/:id/registrations` | Roster with each volunteer's estimated reliability. | NGO (owner) | none |
| Advanced feature | GET | `/api/recommendations` | Match-score ranking of open activities for this volunteer, with reasons. Query: `limit` (1-20). | Volunteer | none |
| Advanced feature | GET | `/api/opportunities/:id/fill-plan` | Smart Fill forecast: probability of enough volunteers, expected shortfall/surplus, attendance distribution and advice. | NGO (owner) | none |
| System | GET | `/api/health` | Liveness and database check. | Public | none |

## Examples (real responses)

### POST /api/auth/register

**Success** (register): `201`

```json
{
  "user": {
    "id": "266f0398-613e-4c41-81dc-2a3df34a554f",
    "email": "demo.1795971481653@example.test",
    "fullName": "Demo Volunteer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [],
    "interests": [],
    "createdAt": "2026-11-29T16:58:01.718Z"
  }
}
```

**Error / second case** (registerBad): `400`

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some values are missing or invalid.",
    "details": [
      {
        "field": "email",
        "message": "Enter a valid email address."
      },
      {
        "field": "password",
        "message": "Use at least 8 characters."
      },
      {
        "field": "password",
        "message": "Include at least one number."
      },
      {
        "field": "fullName",
        "message": "Enter at least 3 characters."
      }
    ],
    "requestId": "835df833-7710-49a0-8b2b-006fe9cf8d27"
  }
}
```

### POST /api/auth/login

**Success** (login): `200`

```json
{
  "user": {
    "id": "ec7237f0-ce7e-4b63-8c48-8899f6ce16ee",
    "email": "vol13@athar.test",
    "fullName": "Rana Tamer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [
      "Teaching"
    ],
    "interests": [
      "Education",
      "Food"
    ],
    "createdAt": "2026-11-29T16:57:58.119Z"
  }
}
```

**Error / second case** (loginBad): `401`

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Incorrect email or password.",
    "requestId": "8a40dcf7-cc63-4778-9350-a6da20847218"
  }
}
```

### POST /api/auth/logout

**Success** (logout): `204`

```json
(no body)
```

**Error / second case** (afterLogout): `401`

```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Your session has ended. Please log in again.",
    "requestId": "df18dc3c-b06e-4ffb-8564-7494710dad05"
  }
}
```

### GET /api/auth/me

**Success** (me): `200`

```json
{
  "user": {
    "id": "ec7237f0-ce7e-4b63-8c48-8899f6ce16ee",
    "email": "vol13@athar.test",
    "fullName": "Rana Tamer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [
      "Teaching"
    ],
    "interests": [
      "Education",
      "Food"
    ],
    "createdAt": "2026-11-29T16:57:58.119Z",
    "organization": null
  }
}
```

**Error / second case** (meAnon): `200`

```json
{
  "user": {
    "id": "266f0398-613e-4c41-81dc-2a3df34a554f",
    "email": "demo.1795971481653@example.test",
    "fullName": "Demo Volunteer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [],
    "interests": [],
    "createdAt": "2026-11-29T16:58:01.718Z",
    "organization": null
  }
}
```

### GET /api/profile

**Success** (profile): `200`

```json
{
  "profile": {
    "id": "ec7237f0-ce7e-4b63-8c48-8899f6ce16ee",
    "email": "vol13@athar.test",
    "fullName": "Rana Tamer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [
      "Teaching"
    ],
    "interests": [
      "Education",
      "Food"
    ],
    "createdAt": "2026-11-29T16:57:58.119Z",
    "availability": [
      {
        "weekday": 2,
        "startHour": 17,
        "endHour": 21
      },
      {
        "weekday": 5,
        "startHour": 8,
        "endHour": 16
      },
      {
        "weekday": 6,
        "startHour": 8,
        "endHour": 16
      }
    ],
    "reliability": {
      "probability": 0.7,
      "attended": 0
    }
  }
}
```

### PATCH /api/profile

**Success** (profileUpdate): `200`

```json
{
  "profile": {
    "id": "ec7237f0-ce7e-4b63-8c48-8899f6ce16ee",
    "email": "vol13@athar.test",
    "fullName": "Rana Tamer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [
      "Teaching"
    ],
    "interests": [
      "Education",
      "Food"
    ],
    "createdAt": "2026-11-29T16:57:58.119Z",
    "availability": [
      {
        "weekday": 5,
        "startHour": 8,
        "endHour": 16
      }
    ],
    "reliability": {
      "probability": 0.7,
      "attended": 0
    }
  }
}
```

### GET /api/organizations/me

**Success** (orgMe): `200`

```json
{
  "organization": {
    "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
    "name": "Nile Table Foundation",
    "contactEmail": "ngo1@athar.test",
    "city": "Cairo",
    "verified": true,
    "verifiedAt": "2026-11-29T16:57:58.097Z"
  }
}
```

### GET /api/organizations
Admin only (volunteers and NGOs get 403, visitors 401). Shortened to two organisations.

```http
GET /api/organizations
Cookie: athar_token=<admin token>
```
```json
{
  "data": [
    {
      "id": "aad55141-d0e0-4643-beb7-030951ab39da",
      "name": "Warm Hands Mansoura",
      "contactEmail": "ngo3@athar.test",
      "city": "Mansoura",
      "verified": false,
      "verifiedAt": null,
      "owner": {
        "name": "Warm Hands Coordinator",
        "email": "ngo3@athar.test"
      },
      "activityCount": 2,
      "upcomingCount": 2
    },
    {
      "id": "03c67d96-5d5b-4c6e-8d24-d493fcd70b4e",
      "name": "Bright Steps Learning",
      "contactEmail": "ngo2@athar.test",
      "city": "Giza",
      "verified": true,
      "verifiedAt": "2026-12-06T19:48:06.960Z",
      "owner": {
        "name": "Bright Steps Coordinator",
        "email": "ngo2@athar.test"
      },
      "activityCount": 3,
      "upcomingCount": 2
    }
  ]
}
```

### PATCH /api/organizations/:id/verify

**Success** (verify): `200`

```json
{
  "organization": {
    "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
    "name": "Nile Table Foundation",
    "contactEmail": "ngo1@athar.test",
    "city": "Cairo",
    "verified": true,
    "verifiedAt": "2026-11-29T16:58:01.870Z"
  }
}
```

### GET /api/opportunities

**Success** (list): `200`

```json
{
  "data": [
    {
      "id": "61d8187c-f75a-466d-aab8-b85488a2ba63",
      "title": "Pack 3,000 meal boxes for weekend distribution",
      "description": "Boxes must leave the hall by the afternoon. A team lead briefs everyone at the start. S...",
      "cause": "Food",
      "city": "Cairo",
      "mode": "On-site",
      "venue": "Community hall, Nasr City",
      "startsAt": "2026-12-02T08:00:00.000Z",
      "durationHours": 4,
      "capacity": 10,
      "requiredSkills": [],
      "urgent": true,
      "smartFill": true,
      "status": "open",
      "organization": {
        "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
        "name": "Nile Table Foundation",
        "verified": true
      },
      "confirmedCount": 10,
      "waitlistCount": 0,
      "spotsLeft": 0,
      "organizationVerified": true,
      "createdAt": "2026-11-29T16:57:58.148Z",
      "updatedAt": "2026-11-29T16:57:58.148Z"
    },
    "..."
  ],
  "meta": {
    "total": 4,
    "limit": 2,
    "offset": 0
  }
}
```

### GET /api/opportunities/:id

**Success** (get): `200`

```json
{
  "opportunity": {
    "id": "82821d2c-0b2f-466c-bce3-e196f3b23ac9",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-05T16:58:01.653Z",
    "durationHours": 4,
    "capacity": 15,
    "requiredSkills": [],
    "urgent": false,
    "smartFill": true,
    "status": "open",
    "organization": {
      "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 15,
    "organizationVerified": true,
    "createdAt": "2026-11-29T16:58:01.879Z",
    "updatedAt": "2026-11-29T16:58:01.879Z"
  }
}
```

**Error / second case** (getGone): `404`

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "We could not find that activity.",
    "requestId": "f5fb318c-6561-419b-9d91-189cd3239d65"
  }
}
```

### POST /api/opportunities

**Success** (create): `201`

```json
{
  "opportunity": {
    "id": "82821d2c-0b2f-466c-bce3-e196f3b23ac9",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-05T16:58:01.653Z",
    "durationHours": 4,
    "capacity": 15,
    "requiredSkills": [],
    "urgent": false,
    "smartFill": true,
    "status": "open",
    "organization": {
      "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 15,
    "organizationVerified": true,
    "createdAt": "2026-11-29T16:58:01.879Z",
    "updatedAt": "2026-11-29T16:58:01.879Z"
  }
}
```

**Error / second case** (createBad): `400`

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some values are missing or invalid.",
    "details": [
      {
        "field": "cause",
        "message": "Invalid option: expected one of \"Food\"|\"Education\"|\"Health\"|\"Environment\"|\"Community\""
      },
      {
        "field": "startsAt",
        "message": "The start time must be in the future."
      },
      {
        "field": "capacity",
        "message": "Too small: expected number to be >=1"
      }
    ],
    "requestId": "713190f4-d438-4bf8-a7a3-999b2e0743b3"
  }
}
```

**Error / second case** (createForbidden): `403`

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "This action is only available to: ngo.",
    "requestId": "20bd94c7-7ec9-4f25-9c6c-b2d21eb06bf0"
  }
}
```

### PATCH /api/opportunities/:id

**Success** (update): `200`

```json
{
  "opportunity": {
    "id": "82821d2c-0b2f-466c-bce3-e196f3b23ac9",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-05T16:58:01.653Z",
    "durationHours": 4,
    "capacity": 20,
    "requiredSkills": [],
    "urgent": true,
    "smartFill": false,
    "status": "open",
    "organization": {
      "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 20,
    "organizationVerified": true,
    "createdAt": "2026-11-29T16:58:01.879Z",
    "updatedAt": "2026-11-29T16:58:01.895Z"
  }
}
```

**Error / second case** (updateForeign): `403`

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You can only manage activities that belong to your organisation.",
    "requestId": "9f7d5c15-7e3f-41f7-9c7b-db4c58346dd2"
  }
}
```

### DELETE /api/opportunities/:id

**Success** (delete): `204`

```json
(no body)
```

### GET /api/opportunities/mine

**Success** (mine): `200`

```json
{
  "data": [
    {
      "id": "22fcf9c4-94a9-4448-af39-8ef486e8ac74",
      "title": "Help a small charity close its year-end books",
      "description": "Reconcile donation receipts with the bank statement and prepare a one-page summary.",
      "cause": "Community",
      "city": "Cairo",
      "mode": "Online",
      "venue": "Online, shared spreadsheet",
      "startsAt": "2026-12-11T16:00:00.000Z",
      "durationHours": 3,
      "capacity": 3,
      "requiredSkills": [
        "Accounting"
      ],
      "urgent": false,
      "smartFill": false,
      "status": "open",
      "organization": {
        "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
        "name": "Nile Table Foundation",
        "verified": true
      },
      "confirmedCount": 0,
      "waitlistCount": 0,
      "spotsLeft": 3,
      "organizationVerified": true,
      "createdAt": "2026-11-29T16:57:58.152Z",
      "updatedAt": "2026-11-29T16:57:58.152Z"
    },
    "..."
  ]
}
```

### POST /api/opportunities/:id/registrations

**Success** (join): `201`

```json
{
  "registration": {
    "id": "46f5b69e-11ac-4e75-a6ff-c7d824d1e0d2",
    "status": "confirmed",
    "code": "ATH-XF2K66",
    "opportunityId": "61d8187c-f75a-466d-aab8-b85488a2ba63"
  },
  "decision": {
    "accept": true,
    "reason": "overbooked_to_cover_expected_no_shows",
    "probability": 0.024
  }
}
```

**Error / second case** (joinAgain): `409`

```json
{
  "error": {
    "code": "ALREADY_REGISTERED",
    "message": "You are already signed up for this activity.",
    "requestId": "dffd20b9-1505-4b6f-b63e-12b960b2eb3c"
  }
}
```

### GET /api/registrations/me

**Success** (myRegs): `200`

```json
{
  "data": [
    {
      "id": "46f5b69e-11ac-4e75-a6ff-c7d824d1e0d2",
      "status": "confirmed",
      "code": "ATH-XF2K66",
      "transport": "public",
      "notes": "Happy to carry boxes",
      "waitlistPosition": null,
      "createdAt": "2026-11-29T16:58:01.907Z",
      "opportunity": {
        "id": "61d8187c-f75a-466d-aab8-b85488a2ba63",
        "title": "Pack 3,000 meal boxes for weekend distribution",
        "description": "Boxes must leave the hall by the afternoon. A team lead briefs everyone at the start. S...",
        "cause": "Food",
        "city": "Cairo",
        "mode": "On-site",
        "venue": "Community hall, Nasr City",
        "startsAt": "2026-12-02T08:00:00.000Z",
        "durationHours": 4,
        "capacity": 10,
        "requiredSkills": [],
        "urgent": true,
        "smartFill": true,
        "status": "open",
        "organization": {
          "id": "ec0ec19f-303a-4ca2-8ef1-236b13fca864",
          "name": "Nile Table Foundation",
          "verified": true
        },
        "confirmedCount": 11,
        "waitlistCount": 0,
        "spotsLeft": 0,
        "organizationVerified": true,
        "createdAt": "2026-11-29T16:57:58.148Z",
        "updatedAt": "2026-11-29T16:57:58.148Z"
      }
    }
  ]
}
```

### PATCH /api/registrations/:id

**Success** (regPatch): `200`

```json
{
  "registration": {
    "id": "46f5b69e-11ac-4e75-a6ff-c7d824d1e0d2",
    "status": "confirmed",
    "code": "ATH-XF2K66",
    "transport": "public",
    "notes": "I can also bring a trolley",
    "opportunityId": "61d8187c-f75a-466d-aab8-b85488a2ba63",
    "createdAt": "2026-11-29T16:58:01.907Z",
    "updatedAt": "2026-11-29T16:58:01.922Z"
  }
}
```

### DELETE /api/registrations/:id

**Success** (cancel): `200`

```json
{
  "registration": {
    "id": "46f5b69e-11ac-4e75-a6ff-c7d824d1e0d2",
    "status": "cancelled",
    "code": "ATH-XF2K66",
    "transport": "public",
    "notes": "I can also bring a trolley",
    "opportunityId": "61d8187c-f75a-466d-aab8-b85488a2ba63",
    "createdAt": "2026-11-29T16:58:01.907Z",
    "updatedAt": "2026-11-29T16:58:01.959Z"
  },
  "promotedCount": 0
}
```

### GET /api/registrations/:id/events

**Success** (events): `200`

```json
{
  "data": [
    {
      "id": 1,
      "event": "confirmed",
      "detail": {
        "decision": {
          "accept": true,
          "reason": "overbooked_to_cover_expected_no_shows",
          "probability": 0.024
        }
      },
      "createdAt": "2026-11-29T16:58:01.907Z"
    }
  ]
}
```

### GET /api/opportunities/:id/registrations

**Success** (roster): `200`

```json
{
  "data": [
    {
      "id": "b8e6e31c-8e83-4e51-a527-2585a4636407",
      "status": "confirmed",
      "code": "ATH-52CECA96",
      "transport": "own",
      "notes": null,
      "createdAt": "2026-11-29T16:57:58.154Z",
      "volunteer": {
        "id": "49c2f2a9-61f8-471d-bbff-350f253a25d3",
        "fullName": "Mariam Hassan",
        "phone": null
      },
      "reliability": {
        "probability": 0.769,
        "attended": 3,
        "sparse": false
      }
    },
    "..."
  ]
}
```

### GET /api/recommendations

**Success** (recs): `200`

```json
{
  "method": "match-score-v1",
  "weights": {
    "skill": 0.3,
    "availability": 0.2,
    "location": 0.15,
    "cause": 0.15,
    "urgency": 0.1,
    "trust": 0.1
  },
  "profileComplete": true,
  "data": [
    {
      "score": 88.8,
      "parts": {
        "skill": 1,
        "availability": 1,
        "location": 0.7,
        "cause": 1,
        "urgency": 0.33,
        "trust": 1
      },
      "reasons": [
        "Uses your Teaching skill",
        "Fits your weekly availability",
        "Matches your interest in Education",
        "Verified NGO"
      ],
      "waitlist": false,
      "opportunity": {
        "id": "61e9f2c6-ce07-49bc-a963-82795456a25f",
        "title": "Weekly maths tutoring for prep-school students",
        "description": "Small groups of five students work through the weekly worksheet with a volunteer tutor.",
        "cause": "Education",
        "city": "Giza",
        "mode": "On-site",
        "venue": "Learning centre, Dokki",
        "startsAt": "2026-12-04T09:00:00.000Z",
        "durationHours": 3,
        "capacity": 6,
        "requiredSkills": [
          "Teaching"
        ],
        "urgent": false,
        "smartFill": false,
        "status": "open",
        "organization": {
          "id": "33b2b4da-07cd-4c2f-ab56-04a6d53ec64a",
          "name": "Bright Steps Learning",
          "verified": true
        },
        "confirmedCount": 1,
        "waitlistCount": 0,
        "spotsLeft": 5,
        "organizationVerified": true,
        "createdAt": "2026-11-29T16:57:58.149Z",
        "updatedAt": "2026-11-29T16:57:58.149Z"
      }
    },
    "..."
  ]
}
```

### GET /api/opportunities/:id/fill-plan

**Success** (fillPlan): `200`

```json
{
  "plan": {
    "capacity": 10,
    "confirmed": 11,
    "smartFill": true,
    "target": 0.9,
    "maxConfirmed": 12,
    "expectedAttendance": 7.6,
    "probabilityOfEnoughVolunteers": 0.101,
    "expectedShortfall": 2.39,
    "expectedSurplus": 0.02,
    "additionalSignupsToReachTarget": null,
    "distribution": [
      0,
      0,
      0.0006,
      0.004,
      0.0187,
      0.0608,
      0.1398,
      0.2274,
      0.2565,
      0.191,
      0.0845,
      0.0168
    ],
    "advice": "Even at the maximum of 12 sign-ups the target confidence is not reachable. Consider rec..."
  }
}
```

### GET /api/health

**Success** (health): `200`

```json
{
  "status": "ok"
}
```
