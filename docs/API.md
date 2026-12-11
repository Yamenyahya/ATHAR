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
| 429 | Too many login or registration attempts, or assistant messages (40 a minute) |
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
| Organisation | PATCH | `/api/organizations/:id/verify` | Mark an organisation verified or not (manual document check). | Admin | `{ verified: boolean }` |
| Activities (CRUD) | GET | `/api/opportunities` | **READ (list).** Open future activities. Query: `q, city, cause, urgent, skillBased, includePast, limit (1-100), offset`. | Public | none |
| Activities (CRUD) | GET | `/api/opportunities/:id` | **READ (one).** | Public | none |
| Activities (CRUD) | POST | `/api/opportunities` | **CREATE.** Post an activity for the NGO's organisation. | NGO | `{ title, description, cause, city, mode?, venue, startsAt (future ISO), durationHours 1-12, capacity 1-500, requiredSkills?, urgent?, smartFill? }` |
| Activities (CRUD) | PATCH | `/api/opportunities/:id` | **UPDATE.** Edit own activity. Rules: capacity cannot drop below confirmed volunteers; time is locked once volunteers are confirmed; `status: "cancelled"` cancels every registration; raising capacity promotes the waitlist. | NGO (owner) | any subset of the create fields plus `status` |
| Activities (CRUD) | DELETE | `/api/opportunities/:id` | **DELETE.** Only when nobody has registered (otherwise 409 `HAS_REGISTRATIONS`: cancel instead). | NGO (owner) | none |
| Activities | GET | `/api/opportunities/mine` | All activities of the NGO's organisation, any status. | NGO | none |
| Registrations | POST | `/api/opportunities/:id/registrations` | Join. Runs in one transaction with row locks: no overbooking, no double-booking. Result is `confirmed` or `waitlisted`, with the reason (Smart Fill policy). | Volunteer | `{ transport?: "own"|"ride-share"|"public", notes? (max 200) }` |
| Registrations | GET | `/api/registrations/me` | My registrations with activity details and waitlist position. | Volunteer | none |
| Registrations | PATCH | `/api/registrations/:id` | Volunteer: edit own `notes`/`transport`. NGO owner: record attendance `status: "attended"|"no_show"` (only after the activity started). | Volunteer (own) / NGO (owner) | `{ transport?, notes?, status? }` |
| Registrations | DELETE | `/api/registrations/:id` | Cancel my registration; the next waitlisted volunteer is promoted automatically. | Volunteer (own) | none |
| Registrations | GET | `/api/registrations/:id/events` | Audit trail of automatic decisions for one registration. | Volunteer (own) / NGO (owner) | none |
| Registrations | GET | `/api/opportunities/:id/registrations` | Roster with each volunteer's estimated reliability. | NGO (owner) | none |
| Advanced feature | GET | `/api/recommendations` | Match-score ranking of open activities for this volunteer, with reasons. Query: `limit` (1-20). | Volunteer | none |
| Assistant | POST | `/api/assistant/message` | The "Ask Athar" assistant. Understands short English or Egyptian-Arabic messages, searches with the match score, and (after the user says yes) joins, cancels or saves preferences for the signed-in volunteer; forecasts for NGOs. Stateless: the browser sends back `context`. Rate limit 40/min. | Public (actions need a volunteer or NGO session) | `{ message (1-500), context?, action?: { type: "join"|"details"|"cancel", id } }` |
| Advanced feature | GET | `/api/opportunities/:id/fill-plan` | Smart Fill forecast: probability of enough volunteers, expected shortfall/surplus, attendance distribution and advice. | NGO (owner) | none |
| System | GET | `/api/health` | Liveness and database check. | Public | none |

## Examples (real responses)

### POST /api/auth/register

**Success** (register): `201`

```json
{
  "user": {
    "id": "6525282b-e7a1-47f4-900a-20187a329c17",
    "email": "demo.1797031518787@example.test",
    "fullName": "Demo Volunteer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [],
    "interests": [],
    "createdAt": "2026-12-11T23:25:19.011Z"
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
    "requestId": "c881f75f-1aeb-4b15-9cb9-8ee8deb0f52c"
  }
}
```

### POST /api/auth/login

**Success** (login): `200`

```json
{
  "user": {
    "id": "4da02bbf-023d-4242-b5b6-ddafbbfe14c6",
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
    "createdAt": "2026-12-11T23:25:15.514Z"
  }
}
```

**Error / second case** (loginBad): `401`

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Incorrect email or password.",
    "requestId": "962483dc-2d32-4b6d-9c21-c6186d72767e"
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
    "requestId": "4093de3d-c0cb-444e-8def-6ae88baa66c8"
  }
}
```

### GET /api/auth/me

**Success** (me): `200`

```json
{
  "user": {
    "id": "4da02bbf-023d-4242-b5b6-ddafbbfe14c6",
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
    "createdAt": "2026-12-11T23:25:15.514Z",
    "organization": null
  }
}
```

**Error / second case** (meAnon): `200`

```json
{
  "user": {
    "id": "6525282b-e7a1-47f4-900a-20187a329c17",
    "email": "demo.1797031518787@example.test",
    "fullName": "Demo Volunteer",
    "phone": null,
    "role": "volunteer",
    "city": "Cairo",
    "skills": [],
    "interests": [],
    "createdAt": "2026-12-11T23:25:19.011Z",
    "organization": null
  }
}
```

### GET /api/profile

**Success** (profile): `200`

```json
{
  "profile": {
    "id": "4da02bbf-023d-4242-b5b6-ddafbbfe14c6",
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
    "createdAt": "2026-12-11T23:25:15.514Z",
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
    "id": "4da02bbf-023d-4242-b5b6-ddafbbfe14c6",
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
    "createdAt": "2026-12-11T23:25:15.514Z",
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
    "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
    "name": "Nile Table Foundation",
    "contactEmail": "ngo1@athar.test",
    "city": "Cairo",
    "verified": true,
    "verifiedAt": "2026-12-11T23:25:15.490Z"
  }
}
```

### PATCH /api/organizations/:id/verify

**Success** (verify): `200`

```json
{
  "organization": {
    "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
    "name": "Nile Table Foundation",
    "contactEmail": "ngo1@athar.test",
    "city": "Cairo",
    "verified": true,
    "verifiedAt": "2026-12-11T23:25:19.254Z"
  }
}
```

### GET /api/opportunities

**Success** (list): `200`

```json
{
  "data": [
    {
      "id": "37556b54-2246-4b12-8baa-05a6040ce18a",
      "title": "Pack 3,000 meal boxes for weekend distribution",
      "description": "Boxes must leave the hall by the afternoon. A team lead briefs everyone at the start. S...",
      "cause": "Food",
      "city": "Cairo",
      "mode": "On-site",
      "venue": "Community hall, Nasr City",
      "startsAt": "2026-12-14T08:00:00.000Z",
      "durationHours": 4,
      "capacity": 10,
      "requiredSkills": [],
      "urgent": true,
      "smartFill": true,
      "status": "open",
      "organization": {
        "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
        "name": "Nile Table Foundation",
        "verified": true
      },
      "confirmedCount": 10,
      "waitlistCount": 0,
      "spotsLeft": 0,
      "organizationVerified": true,
      "createdAt": "2026-12-11T23:25:15.563Z",
      "updatedAt": "2026-12-11T23:25:15.563Z"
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
    "id": "63f29b3e-b1af-4a0a-bf0b-c7b129539bec",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-17T23:25:18.787Z",
    "durationHours": 4,
    "capacity": 15,
    "requiredSkills": [],
    "urgent": false,
    "smartFill": true,
    "status": "open",
    "organization": {
      "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 15,
    "organizationVerified": true,
    "createdAt": "2026-12-11T23:25:19.264Z",
    "updatedAt": "2026-12-11T23:25:19.264Z"
  }
}
```

**Error / second case** (getGone): `404`

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "We could not find that activity.",
    "requestId": "88c4b265-d8f8-4750-8a2a-ac3451e457fc"
  }
}
```

### POST /api/opportunities

**Success** (create): `201`

```json
{
  "opportunity": {
    "id": "63f29b3e-b1af-4a0a-bf0b-c7b129539bec",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-17T23:25:18.787Z",
    "durationHours": 4,
    "capacity": 15,
    "requiredSkills": [],
    "urgent": false,
    "smartFill": true,
    "status": "open",
    "organization": {
      "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 15,
    "organizationVerified": true,
    "createdAt": "2026-12-11T23:25:19.264Z",
    "updatedAt": "2026-12-11T23:25:19.264Z"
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
    "requestId": "8d6c35f6-1fa3-4e0b-a0ac-f2a4056c563b"
  }
}
```

**Error / second case** (createForbidden): `403`

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "This action is only available to: ngo.",
    "requestId": "2aa27ed4-9008-4162-b0a6-9861d27fa5fd"
  }
}
```

### PATCH /api/opportunities/:id

**Success** (update): `200`

```json
{
  "opportunity": {
    "id": "63f29b3e-b1af-4a0a-bf0b-c7b129539bec",
    "title": "Weekend school repainting day",
    "description": "Paint classrooms and hallways with a team lead. Paint and brushes are provided.",
    "cause": "Community",
    "city": "Cairo",
    "mode": "On-site",
    "venue": "Public school, Heliopolis",
    "startsAt": "2026-12-17T23:25:18.787Z",
    "durationHours": 4,
    "capacity": 20,
    "requiredSkills": [],
    "urgent": true,
    "smartFill": true,
    "status": "open",
    "organization": {
      "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
      "name": "Nile Table Foundation",
      "verified": true
    },
    "confirmedCount": 0,
    "waitlistCount": 0,
    "spotsLeft": 20,
    "organizationVerified": true,
    "createdAt": "2026-12-11T23:25:19.264Z",
    "updatedAt": "2026-12-11T23:25:19.283Z"
  }
}
```

**Error / second case** (updateForeign): `403`

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You can only manage activities that belong to your organisation.",
    "requestId": "bf75a385-d965-4d91-81a7-6c686106f78b"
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
      "id": "daa6fc14-5ef5-43e6-ac3f-d5e287e99661",
      "title": "Help a small charity close its year-end books",
      "description": "Reconcile donation receipts with the bank statement and prepare a one-page summary.",
      "cause": "Community",
      "city": "Cairo",
      "mode": "Online",
      "venue": "Online, shared spreadsheet",
      "startsAt": "2026-12-23T16:00:00.000Z",
      "durationHours": 3,
      "capacity": 3,
      "requiredSkills": [
        "Accounting"
      ],
      "urgent": false,
      "smartFill": false,
      "status": "open",
      "organization": {
        "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
        "name": "Nile Table Foundation",
        "verified": true
      },
      "confirmedCount": 0,
      "waitlistCount": 0,
      "spotsLeft": 3,
      "organizationVerified": true,
      "createdAt": "2026-12-11T23:25:15.567Z",
      "updatedAt": "2026-12-11T23:25:15.567Z"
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
    "id": "cf2558b0-46f5-4b6d-8863-84230a45081c",
    "status": "confirmed",
    "code": "ATH-687HUK",
    "opportunityId": "37556b54-2246-4b12-8baa-05a6040ce18a"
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
    "requestId": "313a07e2-6072-48b9-9260-872eb488f15c"
  }
}
```

### GET /api/registrations/me

**Success** (myRegs): `200`

```json
{
  "data": [
    {
      "id": "cf2558b0-46f5-4b6d-8863-84230a45081c",
      "status": "confirmed",
      "code": "ATH-687HUK",
      "transport": "public",
      "notes": "Happy to carry boxes",
      "waitlistPosition": null,
      "createdAt": "2026-12-11T23:25:19.297Z",
      "opportunity": {
        "id": "37556b54-2246-4b12-8baa-05a6040ce18a",
        "title": "Pack 3,000 meal boxes for weekend distribution",
        "description": "Boxes must leave the hall by the afternoon. A team lead briefs everyone at the start. S...",
        "cause": "Food",
        "city": "Cairo",
        "mode": "On-site",
        "venue": "Community hall, Nasr City",
        "startsAt": "2026-12-14T08:00:00.000Z",
        "durationHours": 4,
        "capacity": 10,
        "requiredSkills": [],
        "urgent": true,
        "smartFill": true,
        "status": "open",
        "organization": {
          "id": "5f6f985e-c3ef-4376-a42c-e7327b7e83ef",
          "name": "Nile Table Foundation",
          "verified": true
        },
        "confirmedCount": 11,
        "waitlistCount": 0,
        "spotsLeft": 0,
        "organizationVerified": true,
        "createdAt": "2026-12-11T23:25:15.563Z",
        "updatedAt": "2026-12-11T23:25:15.563Z"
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
    "id": "cf2558b0-46f5-4b6d-8863-84230a45081c",
    "status": "confirmed",
    "code": "ATH-687HUK",
    "transport": "public",
    "notes": "I can also bring a trolley",
    "opportunityId": "37556b54-2246-4b12-8baa-05a6040ce18a",
    "createdAt": "2026-12-11T23:25:19.297Z",
    "updatedAt": "2026-12-11T23:25:19.317Z"
  }
}
```

### DELETE /api/registrations/:id

**Success** (cancel): `200`

```json
{
  "registration": {
    "id": "cf2558b0-46f5-4b6d-8863-84230a45081c",
    "status": "cancelled",
    "code": "ATH-687HUK",
    "transport": "public",
    "notes": "I can also bring a trolley",
    "opportunityId": "37556b54-2246-4b12-8baa-05a6040ce18a",
    "createdAt": "2026-12-11T23:25:19.297Z",
    "updatedAt": "2026-12-11T23:25:19.402Z"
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
      "id": 89,
      "event": "confirmed",
      "detail": {
        "decision": {
          "accept": true,
          "reason": "overbooked_to_cover_expected_no_shows",
          "probability": 0.024
        }
      },
      "createdAt": "2026-12-11T23:25:19.297Z"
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
      "id": "bcd00b1a-6676-49a8-a99d-44fb9edc497c",
      "status": "confirmed",
      "code": "ATH-7A32A680",
      "transport": "own",
      "notes": null,
      "createdAt": "2026-12-11T23:25:15.570Z",
      "volunteer": {
        "id": "1ca60594-5279-43fc-a99c-1d71364d0630",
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
      "score": 68.8,
      "parts": {
        "skill": 1,
        "availability": 0,
        "location": 0.7,
        "cause": 1,
        "urgency": 0.33,
        "trust": 1
      },
      "reasons": [
        "Uses your Teaching skill",
        "Outside your usual free hours",
        "Matches your interest in Education",
        "Verified NGO"
      ],
      "waitlist": false,
      "opportunity": {
        "id": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
        "title": "Weekly maths tutoring for prep-school students",
        "description": "Small groups of five students work through the weekly worksheet with a volunteer tutor.",
        "cause": "Education",
        "city": "Giza",
        "mode": "On-site",
        "venue": "Learning centre, Dokki",
        "startsAt": "2026-12-16T09:00:00.000Z",
        "durationHours": 3,
        "capacity": 6,
        "requiredSkills": [
          "Teaching"
        ],
        "urgent": false,
        "smartFill": false,
        "status": "open",
        "organization": {
          "id": "575d6d12-9fd7-42ed-870c-b66759c35630",
          "name": "Bright Steps Learning",
          "verified": true
        },
        "confirmedCount": 1,
        "waitlistCount": 0,
        "spotsLeft": 5,
        "organizationVerified": true,
        "createdAt": "2026-12-11T23:25:15.564Z",
        "updatedAt": "2026-12-11T23:25:15.564Z"
      }
    },
    "..."
  ]
}
```

### POST /api/assistant/message

**Success** (asstSearch): `200`

```json
{
  "reply": {
    "text": "Here is the best match for teaching in Giza:",
    "cards": [
      {
        "kind": "opportunity",
        "id": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
        "title": "Weekly maths tutoring for prep-school students",
        "organization": "Bright Steps Learning",
        "verified": true,
        "cause": "Education",
        "city": "Giza",
        "mode": "On-site",
        "startsAt": "2026-12-16T09:00:00.000Z",
        "when": "Wed 16 Dec, 11:00 am",
        "durationHours": 3,
        "spotsLeft": 5,
        "capacity": 6,
        "urgent": false,
        "smartFill": false,
        "score": 75.8,
        "reasons": [
          "Uses Teaching",
          "In Giza",
          "Verified NGO"
        ],
        "waitlist": false,
        "joinable": true
      }
    ],
    "quickReplies": [
      {
        "label": "Join the first",
        "send": "join the first one"
      },
      {
        "label": "Online only",
        "send": "online only"
      },
      {
        "label": "Start over",
        "send": "start over"
      }
    ],
    "links": []
  },
  "context": {
    "prefs": {
      "cities": [
        "Giza"
      ],
      "causes": [],
      "skills": [
        "Teaching"
      ],
      "days": [],
      "timeWindow": null,
      "timeLabel": null,
      "dateRange": null,
      "mode": null,
      "urgent": false
    },
    "lastResults": [
      {
        "id": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
        "title": "Weekly maths tutoring for prep-school students"
      }
    ],
    "lastKind": "opportunities",
    "focusId": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
    "page": 0,
    "pending": null
  },
  "changed": false,
  "understood": true,
  "intent": "find",
  "user": null
}
```

**Error / second case** (asstJoinAsk): `200`

```json
{
  "reply": {
    "text": "Sign you up for \"Weekly maths tutoring for prep-school students\" on Wed 16 Dec, 11:00 a...",
    "cards": [
      {
        "kind": "opportunity",
        "id": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
        "title": "Weekly maths tutoring for prep-school students",
        "organization": "Bright Steps Learning",
        "verified": true,
        "cause": "Education",
        "city": "Giza",
        "mode": "On-site",
        "startsAt": "2026-12-16T09:00:00.000Z",
        "when": "Wed 16 Dec, 11:00 am",
        "durationHours": 3,
        "spotsLeft": 5,
        "capacity": 6,
        "urgent": false,
        "smartFill": false,
        "score": null,
        "reasons": [],
        "waitlist": false,
        "joinable": true
      }
    ],
    "quickReplies": [
      {
        "label": "Yes, own transport",
        "send": "yes, own transport"
      },
      {
        "label": "Yes, public transport",
        "send": "yes, public transport"
      },
      {
        "label": "Yes, need a ride",
        "send": "yes, ride-share"
      },
      {
        "label": "No",
        "send": "no"
      }
    ],
    "links": []
  },
  "context": {
    "prefs": {
      "cities": [
        "Giza"
      ],
      "causes": [],
      "skills": [
        "Teaching"
      ],
      "days": [],
      "timeWindow": null,
      "timeLabel": null,
      "dateRange": null,
      "mode": null,
      "urgent": false
    },
    "lastResults": [
      {
        "id": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
        "title": "Weekly maths tutoring for prep-school students"
      }
    ],
    "lastKind": "opportunities",
    "focusId": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
    "page": 0,
    "pending": {
      "type": "join",
      "opportunityId": "0026f3eb-2c7f-430c-9cf3-de066f6fb760",
      "title": "Weekly maths tutoring for prep-school students",
      "transport": null
    }
  },
  "changed": false,
  "understood": true,
  "intent": "join",
  "user": {
    "role": "volunteer"
  }
}
```

**Error / second case** (asstBad): `400`

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some values are missing or invalid.",
    "details": [
      {
        "field": "message",
        "message": "Type a message."
      },
      {
        "field": "context.prefs.cities",
        "message": "Invalid option: expected one of \"Cairo\"|\"Giza\"|\"Alexandria\"|\"Mansoura\""
      }
    ],
    "requestId": "eb94ef17-7a07-4e9b-93d1-127f8be55883"
  }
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
