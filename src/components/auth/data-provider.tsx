"use client"

// The app's boot sequence: authenticate, fill the cache, then render.
//
// The gate before `children` is not optional. Pages read their data
// synchronously during render, and several read it exactly once on mount — if
// they rendered before dataStore.loadAll() resolved they would each show an
// empty table and never recover.

import { useEffect, useRef, useState, type ReactNode } from "react"
import { neon } from "@/lib/neon/client"
import { loadAll, subscribePolling } from "@/lib/store/dataStore"
import * as profileRepository from "@/lib/repositories/profileRepository"
import { AuthUserProvider, useCurrentUser } from "@/lib/identity/current-user"
import { Loader } from "@/components/motion/loader"
import { ThemeSync } from "@/components/shell/theme-sync"
import { LoginView } from "./login-view"
import { needsOnboarding, OnboardingView } from "./onboarding-view"

type Phase =
  | { kind: "checking" }
  | { kind: "signed-out" }
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "failed"; message: string }

export function DataProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: "checking" })
  const [session, setSession] = useState<{ user: { id: string; email?: string | null } } | null>(null)

  // Which account the phase below currently describes. Compared rather than
  // assumed, because the session store emits for things that are not a change
  // of user: a refetch on window focus, a token refresh. Treating
  // those as a new sign-in would drop the app back to "loading" for a user id
  // the effect below has already loaded, and nothing would ever finish it.
  const currentUserId = useRef<string | undefined>(undefined)
  const hasSeenFirstEvent = useRef(false)

  // Better Auth's session store, not onAuthStateChange: neon-js 0.9's
  // SupabaseAuthAdapter only forwards sign-in/sign-out events that came from
  // *another* tab, so a sign-in in this one would never arrive. The store
  // emits its current value on subscribe (isPending while the first check
  // runs), so it covers the initial check as well as later sign-in/sign-out.
  useEffect(() => {
    return neon.auth.getBetterAuthInstance().useSession.subscribe((value) => {
      if (value.isPending) return
      const user = value.data?.user
      const next = user ? { user: { id: user.id, email: user.email } } : null
      setSession(next)

      const nextUserId = next?.user.id
      // The first event must always move the phase off "checking", even for a
      // signed-out visitor, where nextUserId (undefined) would otherwise equal
      // the ref's untouched initial value and short-circuit below.
      if (nextUserId === currentUserId.current && hasSeenFirstEvent.current) return
      hasSeenFirstEvent.current = true
      currentUserId.current = nextUserId
      setPhase(nextUserId ? { kind: "loading" } : { kind: "signed-out" })
    })
  }, [])

  const userId = session?.user.id
  const email = session?.user.email ?? ""

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    let unsubscribe: (() => void) | undefined

    loadAll().then(
      async () => {
        if (cancelled) return
        // A new account gets its profile row here, on first sign-in (Neon Auth
        // has no hook to create it with the account). Normally this finds one
        // already in the cache and does nothing.
        try {
          await profileRepository.ensure(userId, defaultNameFromEmail(email))
        } catch (error) {
          // Without a profile the app can't onboard or remember anything for
          // this account, so stop here instead of rendering a half-working app.
          // The usual cause is an account missing from public.allowed_users:
          // its reads come back empty and this insert is the first refusal.
          console.error("Could not create this account's profile", error)
          if (cancelled) return
          setPhase({ kind: "failed", message: describeError(error) })
          return
        }
        if (cancelled) return
        unsubscribe = subscribePolling()
        setPhase({ kind: "ready" })
      },
      (error: unknown) => {
        if (cancelled) return
        setPhase({ kind: "failed", message: describeError(error) })
      },
    )

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [userId, email])

  if (phase.kind === "signed-out") return <LoginView />

  if (phase.kind === "failed") {
    return (
      <BootMessage
        title="Couldn't load your data"
        detail={phase.message}
        action={
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="text-sm font-medium text-foreground underline underline-offset-4"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => void neon.auth.signOut()}
              className="text-sm font-medium text-foreground underline underline-offset-4"
            >
              Sign out
            </button>
          </div>
        }
      />
    )
  }

  if (phase.kind !== "ready" || !userId) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-2 p-6 text-center">
        <Loader variant="scramble" />
      </div>
    )
  }

  return (
    <AuthUserProvider user={{ id: userId, email }}>
      {/* Applies the account's theme preference once the profile is in the
          cache, and follows the OS from then on while it is "system". */}
      <ThemeSync />
      <OnboardingGate>{children}</OnboardingGate>
    </AuthUserProvider>
  )
}

/**
 * Stands in for the app until this account has chosen a Design role
 * (`needsOnboarding`, docs/PRD.MD §6.1). A separate component so it can call
 * `useCurrentUser`, which needs the `AuthUserProvider` above it in the tree.
 */
function OnboardingGate({ children }: { children: ReactNode }) {
  const currentUser = useCurrentUser()
  if (currentUser && needsOnboarding(currentUser.profile)) return <OnboardingView />
  return <>{children}</>
}

/**
 * PostgrestError (thrown by dataStore's fetchTable) is a plain `{message,
 * details, hint, code}` object, not a real `Error` — `instanceof Error` on one
 * is always false, which used to make every load failure here show the same
 * unhelpful "Unknown error" regardless of what actually went wrong.
 */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string" &&
    (error as { message: string }).message
  ) {
    return (error as { message: string }).message
  }
  return "Unknown error"
}

/** "dimas.aditya@bni.co.id" -> "Dimas Aditya". A first value for a name field the user then owns — the same rule the database trigger uses. */
function defaultNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? ""
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function BootMessage({
  title,
  detail,
  action,
}: {
  title: string
  detail?: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-2 p-6 text-center">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {detail ? (
        <p className="max-w-md text-sm text-muted-foreground">{detail}</p>
      ) : null}
      {action}
    </div>
  )
}
