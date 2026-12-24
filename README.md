# Splitwise

A self-hosted Splitwise for trips, flats and friends. Rupees only, installs on a phone, and works offline.

- Sign in with email or username, or with Google.
- Groups you share with an invite link or code. No email server needed.
- Add people by name before they have an account. When they join, they pick their name and take over its expenses.
- Six ways to split: equally, exact amounts, percent, shares, equally plus extras, or item by item with tax and discount in proportion. One or several people can pay.
- Simplify debts, per group: settles everyone with the fewest payments.
- Settle up, comments, search, activity with undo, totals by category, CSV export.

## Run it locally

Needs [Bun](https://bun.sh) and Docker.

```bash
bun install
bun run db:up     # Postgres on localhost:5434
bun run dev       # http://localhost:3001
```

`bun install` does not create the `.env` files. If they are missing, see "Settings" below. Tables are created when the server starts.

| Command | What it does |
| --- | --- |
| `bun run test` | Unit tests, plus API tests against a throwaway database (needs `db:up`) |
| `bun run check-types` | Type-checks every package |
| `bun run db:generate` | Writes a migration after you change the schema |
| `bun run reset-password <email>` | Prints a temporary password. This is the "forgot password" flow, since there is no email |

The service worker only runs in production builds, so test offline use with `bun run docker:up`.

## Settings

`apps/server/.env`

```bash
BETTER_AUTH_SECRET=      # 32+ random characters: openssl rand -base64 32
BETTER_AUTH_URL=         # The address people open, e.g. https://split.example.com
DATABASE_URL=            # postgresql://user:password@host:5432/dbname
GOOGLE_CLIENT_ID=        # Optional. Leave both empty to hide the Google button
GOOGLE_CLIENT_SECRET=
```

`apps/web/.env`

```bash
SERVER_URL=http://localhost:3000   # Where the web app finds the API. Only for running without Docker
```

For Google, create an OAuth client (type "Web application") and add this redirect URI:
`<BETTER_AUTH_URL>/api/auth/callback/google`

## Host it

Phones only allow installing and offline use over **https**, so the app needs a domain with a certificate.

### Coolify

1. Add the repository as a resource with the **Docker Compose** build pack and `/docker-compose.yml` as the file.
2. Under **Environment Variables**, set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `DATABASE_URL`, plus the two Google ones if you use them. `BETTER_AUTH_URL` is the https address, without a slash at the end.
3. Set the domain on the **web** service with its port: `https://split.example.com:3001`. The port tells Coolify where to send traffic; people still open the plain address. Leave the domain of `splitwise-server` empty.
4. If Postgres also runs in Coolify, use its internal URL and turn on **Connect To Predefined Network** for this resource.

### Any other machine

1. Fill in `apps/server/.env` with your real address and database.
2. `bun run docker:up`
3. Point your reverse proxy at port 3001.

Sign-in attempts are limited per visitor using `X-Forwarded-For`, so the proxy must set that header to the visitor's address and not pass on what the visitor sent. Caddy and Coolify's proxy do this by default. For nginx:

```nginx
proxy_set_header X-Forwarded-For $remote_addr;
```

To use the bundled Postgres from inside Compose, run `bun run db:up` and set the host in `DATABASE_URL` to `db:5432` instead of `localhost:5434`.

### Reset someone's password

In a terminal on the `splitwise-server` container:

```bash
bun run src/reset-password.ts someone@example.com
```

## How it works

```
apps/web        Next.js. One static page, a small client router, and the offline store
apps/server     Elysia. Auth, sync and invites
packages/core   The rules: paise arithmetic, splits, balances, simplify, what is allowed
packages/db     Drizzle schema and migrations
packages/auth   Better Auth setup
packages/ui     Shared components and colours
```

**Money** is always a whole number of paise. When an amount does not divide evenly, the leftover paise are handed out so the parts add up exactly, and who gets them varies between expenses.

**Changes** (`Op` in `packages/core/src/model.ts`) are queued in IndexedDB and shown immediately. The app sends the queue when it can. The server applies each change once, under a lock on the group, using the same `applyOp` the client used. If two people edit the same expense, the last one to sync wins and both edits show in the activity list. A change that is no longer allowed, such as editing an expense someone deleted, is reported instead of dropped silently.

**Offline** works because every address serves the same page, so one cached copy opens any link. Joining a group, signing in and account changes need a connection.
