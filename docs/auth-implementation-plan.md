# Auth Implementation Plan (T3 Stack)

**Status: not implemented.** The app currently assumes a **single user** (see `src/constants.ts` → `DEFAULT_USER_ID`). Use this plan when you add real auth.

This document plans authentication consistent with the T3 stack: **NextAuth.js (Auth.js)** with **Drizzle adapter**, session in tRPC context, protected procedures, plus **user seeding** and **dev-only impersonation**.

---

## 1. Overview

| Piece | Choice |
|-------|--------|
| Auth library | **NextAuth.js** (Auth.js v5) — standard in T3 |
| Session store | **Database** (Drizzle adapter) — User, Account, Session, VerificationToken tables |
| Session in tRPC | Pass `session` from `auth()` into `createTRPCContext` |
| Protected API | `protectedProcedure` — throws `UNAUTHORIZED` if no session; canvas router uses it and reads `ctx.session.user.id` |
| Dev seed | Script to insert **User** (and optionally **Account**) rows for test users |
| Dev impersonation | **Credentials provider** for dev-only users + optional **impersonate API** that sets session to another user (dev only) |

---

## 2. Dependencies & Env

- **Install:** `next-auth` (v5 / Auth.js), `@auth/drizzle-adapter`.
- **Env (server):** Extend `src/env.js` with:
  - `AUTH_SECRET` — required; use `openssl rand -base64 32`.
  - For OAuth (optional): e.g. `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` (or GitHub, Google, etc.).
  - **Dev impersonation:** `DEV_IMPERSONATE_SECRET` (optional) — shared secret to allow POST /api/auth/impersonate in development only.

---

## 3. Database: Auth Tables (Drizzle)

Use the **Auth.js Drizzle adapter** default PostgreSQL schema so the adapter works without custom table names.

Add to `src/server/db/schema.ts` (with the same `createTable` / `pgTableCreator` pattern and table prefix if desired; the adapter can accept custom table names):

### 3.1 Tables (match [Auth.js Drizzle adapter schema](https://authjs.dev/getting-started/adapters/drizzle))

- **User** — `id` (text, PK), `name`, `email`, `emailVerified` (timestamp), `image`.
- **Account** — `userId` (FK → User), `type`, `provider`, `providerAccountId`, `refresh_token`, `access_token`, `expires_at`, etc. Composite PK `(provider, providerAccountId)`.
- **Session** — `sessionToken` (PK), `userId` (FK → User), `expires`.
- **VerificationToken** — `identifier`, `token`, `expires`. Composite PK `(identifier, token)`.

Use the **exact column names and types** from the [official Drizzle adapter PostgreSQL schema](https://authjs.dev/getting-started/adapters/drizzle) (copy from the “PostgreSQL” tab). Table names can be prefixed (e.g. `excalidraw-ai_user`) and passed to `DrizzleAdapter(db, { usersTable, accountsTable, sessionsTable, verificationTokensTable })`.

### 3.2 Canvas ↔ User

- **Canvas** already has `userId: text`. Add FK: `userId` references `user.id` (optional but recommended). No schema change to column type; ensure User `id` is text (Auth.js uses string ids).

### 3.3 Migration

- New migration (e.g. `0002_*.sql`) that creates the four auth tables (and optionally adds FK from `canvas.userId` to `user.id` if you add a `user` table with the same prefix).

---

## 4. NextAuth Config (`src/server/auth.ts` or `src/server/auth/config.ts`)

- **Adapter:** `DrizzleAdapter(db, { usersTable, accountsTable, sessionsTable, verificationTokensTable })` (or omit the second arg if using default table names and no prefix).
- **Providers:**
  - **Production:** At least one OAuth provider (e.g. Discord, GitHub, Google) using env vars.
  - **Development:** Add a **Credentials** provider that allows logging in as seeded users (see §7). Example: credentials `{ email, password }`; in `authorize`, check email/password against a dev-only list or a simple shared dev password for seeded users; return the corresponding User object (or `{ id, email, name }`) so NextAuth creates/updates the session.
- **Callbacks:**
  - **session:** Include `user.id` on the session (and optionally `user.email`, `user.name`) so tRPC can use `ctx.session.user.id`. Use **module augmentation** so `session.user.id` is typed (see T3 docs).
- **Session strategy:** Default **database** sessions (adapter writes to Session table). No need for JWT unless you need Next.js middleware to protect routes by session.
- **Exports:** `auth`, `signIn`, `signOut`, `handlers` (for the App Router route handler).

---

## 5. Next.js App Router Route

- **File:** `src/app/api/auth/[...nextauth]/route.ts` (or the path your NextAuth config uses).
- **Content:** Export GET and POST from the NextAuth `handlers` so Auth.js serves `/api/auth/*` (signin, signout, callback, etc.).

---

## 6. tRPC Context & Protected Procedure

- **Context:** In `createTRPCContext`, call `auth()` (the NextAuth helper that reads the session from the request). Pass `session` into the context. Signature can stay `createTRPCContext(opts: { headers: Headers })`; inside, get the session via `auth()` (Auth.js v5 exposes this for App Router). So: `const session = await auth(); return { db, session, ...opts };`.
- **Types:** Context type will include `session: Session | null` (or similar). Ensure the type is accurate so middleware and procedures see it.
- **protectedProcedure:** New procedure that uses middleware: if `!ctx.session?.user` then `throw new TRPCError({ code: "UNAUTHORIZED" })`; else `next({ ctx: { ...ctx, session: ctx.session } })` so downstream `ctx.session.user.id` is defined.
- **Canvas router:** Switch from `publicProcedure` + input `userId` to **protectedProcedure**; use `ctx.session.user.id` as `userId` for create, update, updateContent, delete, list, and getById (when enforcing ownership). Remove `userId` from all canvas procedure inputs (no longer passed by client).

---

## 7. User Seeding (Development)

- **Goal:** Insert one or more **User** rows (and optionally **Account** rows if you want OAuth-linked accounts) so that devs can sign in or be impersonated.
- **Where:** `src/server/db/seed-users.ts` (or extend existing seed). Run with the same pattern as the canvas seed (e.g. `pnpm db:seed:users`), loading `.env` first.
- **What to insert:**
  - **User:** `id` (e.g. fixed UUIDs or nanoid), `name`, `email`, `emailVerified: null`, `image: null`. Use emails like `alice@dev.local`, `bob@dev.local`.
  - **Account (optional):** If you use Credentials provider only, you may not need Account rows; NextAuth can still create a session for a user returned from `authorize`. If you use the database adapter and Credentials, check Auth.js behavior: some setups create a session by user id without an Account row. If the adapter requires an Account, add one per seeded user (e.g. `provider: "credentials"`, `providerAccountId: user.id`).
- **Idempotency:** Use `insert(...).onConflictDoNothing()` or check-if-exists so re-running the seed doesn’t duplicate users.
- **Documentation:** In README or `docs/`, list the seeded emails (and dev password if using Credentials) and that they are for development only.

---

## 8. Impersonation (Development Only)

Two complementary options; you can implement one or both.

### Option A: Credentials provider (no extra route)

- In **development only**, configure a Credentials provider that accepts e.g. `email` + `password`.
- Seeded users share a single dev password (e.g. `password` or from `DEV_SEED_PASSWORD`).
- In `authorize`, validate credentials and return the User (or `{ id, email, name }`) for that email. No separate “impersonate” route; devs “log in as” by choosing the seeded user’s email and the dev password on the sign-in page.

### Option B: Impersonate API route (dev-only)

- **Route:** `POST /api/auth/impersonate` (or under a custom path).
- **Body:** `{ userId: string }` (and optionally `secret` or header for `DEV_IMPERSONATE_SECRET`).
- **Behavior:** Only when `NODE_ENV === "development"` and (if set) `DEV_IMPERSONATE_SECRET` matches: create or update a session so the current request’s user becomes `userId`. Implementation depends on session strategy:
  - **Database sessions:** Create a Session row for `userId`, set the session cookie to that session token, redirect or return 200.
  - **JWT:** If you switched to JWT, you’d set a cookie with a new JWT for `userId`.
- **Security:** Guard with `NODE_ENV === "development"` and optionally `DEV_IMPERSONATE_SECRET`. Do **not** expose this in production (e.g. strip route in prod or return 404).
- **UI:** In dev, add a small “Impersonate” dropdown or page that lists seeded users and POSTs to this endpoint, then redirects to the app so the user is now signed in as that user.

---

## 9. Implementation Order

1. **Schema & migration:** Add User, Account, Session, VerificationToken (and optional canvas FK to User). Run migration.
2. **Auth config:** Create `src/server/auth.ts` (or auth config file), wire DrizzleAdapter, one OAuth provider (or Credentials for dev), session callback with `user.id`, module augmentation for Session type.
3. **API route:** Add `src/app/api/auth/[...nextauth]/route.ts` with handlers.
4. **tRPC:** Add `session` to `createTRPCContext` via `auth()`, add `protectedProcedure`, refactor canvas router to use `protectedProcedure` and `ctx.session.user.id`.
5. **Seed users:** Implement `db:seed:users` and document seeded emails/password.
6. **Impersonation (optional):** Add Credentials provider for dev and/or POST /api/auth/impersonate; add minimal dev UI to impersonate.

---

## 10. File Summary

| File | Purpose |
|------|--------|
| `src/server/db/schema.ts` | Add `user`, `account`, `session`, `verificationToken` tables (Auth.js Drizzle schema). |
| `src/env.js` | Add `AUTH_SECRET`; optional: OAuth vars, `DEV_IMPERSONATE_SECRET`, `DEV_SEED_PASSWORD`. |
| `src/server/auth.ts` (or `auth/config.ts`) | NextAuth config: adapter, providers, callbacks, export `auth`, `signIn`, `signOut`, `handlers`. |
| `src/app/api/auth/[...nextauth]/route.ts` | Export GET/POST from NextAuth handlers. |
| `src/server/api/trpc.ts` | Context: call `auth()`, pass `session`; add `protectedProcedure`. |
| `src/server/api/routers/canvas.ts` | Use `protectedProcedure`, remove `userId` from inputs, use `ctx.session.user.id`. |
| `src/server/db/seed-users.ts` | Insert seeded User (and optionally Account) rows; run via `pnpm db:seed:users`. |
| `docs/auth-implementation-plan.md` | This plan. |

---

## 11. Security Notes

- **AUTH_SECRET** must be set in production and kept secret.
- **Impersonation** must be disabled or unreachable in production (`NODE_ENV` check + optional secret).
- **Credentials provider** with a single dev password is acceptable only in development; do not use it as the sole production login.
- Always enforce ownership in procedures (e.g. canvas CRUD) using `ctx.session.user.id`; never trust a client-supplied `userId` for authorization.

This plan keeps the T3 stack’s standard choices (NextAuth + Drizzle + tRPC session + protected procedures) and adds a clear path for seeding and dev-only impersonation.
