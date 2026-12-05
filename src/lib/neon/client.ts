// The one Neon client for the whole app (docs/PRD.MD §34).
//
// Neon Auth (sign-in, sessions, password reset) plus the Neon Data API — a
// PostgREST endpoint over the same database. SupabaseAuthAdapter gives
// `neon.auth` the supabase-js method names this app was written against, and
// `neon.from()` is the same PostgREST query builder, so the move from Supabase
// changed this file and very little else (docs/DECISIONS.md "Supabase to
// Neon").
//
// Browser-only on purpose: every page in this app is a client component, there
// are no server actions and no server-side data fetching. The signed-in user's
// JWT rides along on every Data API request, and Row Level Security
// (db/schema.sql) — not any redirect — is what actually keeps the data private.

// Pinned to 0.9.0-beta in package.json. On upgrade, re-check whether
// onAuthStateChange reports same-tab sign-in/sign-out; DataProvider works
// around it not doing so (docs/DECISIONS.md "Supabase to Neon").
import { createClient, SupabaseAuthAdapter } from "@neondatabase/neon-js";

const authUrl = process.env.NEXT_PUBLIC_NEON_AUTH_URL;
const dataApiUrl = process.env.NEXT_PUBLIC_NEON_DATA_API_URL;

if (!authUrl || !dataApiUrl) {
  // Fail loudly at import time rather than as a confusing "Failed to fetch"
  // on every query. See .env.example for where these come from.
  throw new Error(
    "Missing NEXT_PUBLIC_NEON_AUTH_URL or NEXT_PUBLIC_NEON_DATA_API_URL — copy .env.example to .env.local and fill them in.",
  );
}

export const neon = createClient({
  auth: { adapter: SupabaseAuthAdapter(), url: authUrl },
  dataApi: { url: dataApiUrl },
});

/** What a rejected Data API (PostgREST) request reports. */
export type PostgrestError = { message: string; code: string; details: string; hint: string };
