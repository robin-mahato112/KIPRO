# Repository architecture

## Runtime layers

| Path | Responsibility |
|---|---|
| `app/` | React screens and server route handlers |
| `app/api/` | Authenticated application boundaries and validation |
| `components/ui/` | Reusable visual primitives |
| `lib/kitchen-*` | Permissions, general records and shared venue context |
| `lib/roster-*` | Workforce entities, validation and atomic roster writes |
| `db/` and `drizzle/` | Database schema and append-only migrations |
| `tests/` | Route-level workflow and permission tests |
| `docs/` | Product scope, architecture and competitive gap decisions |
| `public/` | Locally served approved/static assets |

## Product modules

The primary product is workforce operations. Optional experiments such as invoices, catalogue, reservations and customer pages remain isolated behind their own components and API routes. They must not be reintroduced into primary navigation until their end-to-end workflow has an owner, acceptance test and real venue data.

## Security boundaries

- Hosted identity is accepted only from the Sites dispatcher.
- API routes authorize every read and write on the server.
- Staff PINs are salted and hashed; failed attempts are throttled.
- Attendance and profile images use private object storage.
- Kiosk timestamps come from the server.
- Roster writes use a venue revision guard so stale multi-record changes fail atomically.

## Local development

Run `npm ci`, then `npm run dev`. Local mode uses the development identity and local D1/R2 state. The public repository intentionally contains no private Site project identifier or production credentials.
