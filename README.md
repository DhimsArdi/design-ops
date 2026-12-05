# DesignOps

Internal design portfolio and manpower visibility tool. It maps projects, timelines, team structure, squads, designers, project ownership, business stakeholders, and cross-squad designer assignments.

See [`/docs/PRD.MD`](docs/PRD.MD) for the current product requirements, [`/docs/DECISIONS.md`](docs/DECISIONS.md) for why the architecture looks the way it does, and [`/docs/CHANGELOG.md`](docs/CHANGELOG.md) for what has changed.

## Setup

The app runs on a [Neon](https://neon.tech) project with **Neon Auth** and the **Data API** (auth provider: Neon Auth, schema `public`) enabled. Once, per project:

1. **Point the app at it.** Copy `.env.example` to `.env.local` and fill in the Auth URL, Data API URL and the two connection strings from the Neon Console.

2. **Create the schema.** With psql 17+ (`brew install libpq`), run [`db/schema.sql`](db/schema.sql) against the direct connection string, then [`db/seed.sql`](db/seed.sql) for demo data:

   ```bash
   psql "$DATABASE_URL_UNPOOLED" -1 -f db/schema.sql
   psql "$DATABASE_URL_UNPOOLED" -f db/seed.sql      # optional demo data
   ```

3. **Close sign-up.** Neon Console → Auth → Settings → turn sign-up off. Access is also gated by the `public.allowed_users` table (below), so a stray account still sees nothing.

4. **Trust each origin.** Neon Console → Auth → Settings → trusted domains: add every origin the app runs on (`http://localhost:3000`, plus staging and production). Sign-in and password-reset requests from any other origin are refused.

### Adding a member

1. Neon Console → Auth → Users → create the user with their email.
2. Add them to the access list (the console's SQL Editor, or psql against `DATABASE_URL_UNPOOLED`):

   ```sql
   insert into public.allowed_users (user_id)
   select id from neon_auth."user" where email = 'new.person@example.com';
   ```

3. Tell them to set their password with **Forgot password?** on the sign-in screen. On first sign-in they go through Onboarding.

To remove someone, delete their row from `public.allowed_users` (or the user itself in the console, which removes both).

### Data moved over from Supabase

The data was copied from the old Supabase project's backup (1 Nov 2026) in December 2026; see `docs/DECISIONS.md` "Supabase to Neon". Passwords did not carry over — every existing user sets a new one with **Forgot password?** on the sign-in screen.

[`db/migrations/`](db/migrations) holds incremental changes, all already folded into `schema.sql`: 001–007 are from the Supabase era (history only), 008 is the Neon access hardening.

Then:

```bash
npm install
npm run dev
```

## Architecture

```text
UI (client components)
→ repositories (synchronous)
→ dataStore (in-memory cache of every table)
↕ Neon — Postgres + Neon Auth + Data API (PostgREST)
```

Data is shared: everyone signed in sees the same portfolio, and edits propagate without a reload (every table is polled every 15 seconds and when the tab regains focus). The repository layer is synchronous by design so that pages can read during render; `src/lib/store/dataStore.ts` explains what that costs and how it is paid for.
