// Where a Neon Auth email should send someone back to (docs/PRD.MD §6.2).
//
// Built from the origin the browser is actually on, so the same build works on
// localhost, on a preview deployment and in production without an environment
// variable to forget. No hostname is written down anywhere in this codebase.
//
// Neon Auth still has to trust the resulting origin: Console → Auth →
// Settings → trusted domains must list each one (localhost included for local
// development). A redirect to an untrusted origin is refused outright, so the
// reset email is never sent.

/** Absolute URL for `path` on the current origin, e.g. "/reset-password" -> "https://designops.example.com/reset-password". */
export function authRedirectUrl(path: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  return new URL(path, window.location.origin).toString();
}
