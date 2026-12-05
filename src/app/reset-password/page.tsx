"use client"

// Step two of password recovery — where the emailed link lands
// (docs/PRD.MD §6.2).
//
// The emailed link goes to Neon Auth first, which checks the one-time token
// and redirects here with `?token=…` if it is still valid, or with
// `?error=INVALID_TOKEN` if it has expired or was already used. The token is
// sent back with the new password; no session exists until the person signs in
// with it afterwards.
//
// Renders outside DataProvider (see AppFrame): a person who needs this cannot
// sign in.

import { Suspense, useState, type FormEvent } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { AuthLayout, BackToSignIn } from "@/components/auth/auth-layout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MIN_PASSWORD_LENGTH, describePasswordError } from "@/lib/auth/password"
import { neon } from "@/lib/neon/client"

type Phase = "ready" | "invalid" | "done"

// useSearchParams() needs a Suspense boundary (see the default export below).
function ResetPasswordContent() {
  const searchParams = useSearchParams()
  // Neon Auth sends ?error=INVALID_TOKEN instead of a token for an expired or
  // already-used link.
  const token = searchParams.get("error") ? null : searchParams.get("token")
  const [phase, setPhase] = useState<Phase>(token ? "ready" : "invalid")

  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ next?: string; confirm?: string }>({})

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return

    setFormError(null)
    setFieldErrors({})

    const nextErrors: { next?: string; confirm?: string } = {}
    if (password.length < MIN_PASSWORD_LENGTH) {
      nextErrors.next = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    }
    if (password !== confirmPassword) {
      nextErrors.confirm = "Passwords do not match."
    }
    if (nextErrors.next || nextErrors.confirm) {
      setFieldErrors(nextErrors)
      return
    }

    setSubmitting(true)
    try {
      const { error } = await neon.auth
        .getBetterAuthInstance()
        .resetPassword({ newPassword: password, token: token ?? "" })
      if (error) {
        if (/invalid.token|expired/i.test(error.message ?? "")) setPhase("invalid")
        else setFormError(describePasswordError(error.message ?? ""))
        return
      }
      // Finishing at the sign-in screen proves the new password works.
      setPhase("done")
    } catch {
      setFormError("Couldn't reach DesignOps. Check your connection and try again.")
    } finally {
      setSubmitting(false)
    }
  }

  if (phase === "invalid") {
    return (
      <AuthLayout
        title="This link has expired"
        description="Password reset links are valid for one hour and can only be used once. Request a new one to continue."
        footer={<BackToSignIn />}
      >
        <Button render={<Link href="/forgot-password" />} nativeButton={false}>
          Request a new link
        </Button>
      </AuthLayout>
    )
  }

  if (phase === "done") {
    return (
      <AuthLayout
        title="Password updated"
        description="Your password has been successfully changed. Sign in with it to continue."
      >
        <Button render={<Link href="/" />} nativeButton={false}>
          Back to sign in
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Set a new password"
      description="Choose a password you don't use anywhere else."
      footer={<BackToSignIn />}
    >
      <form onSubmit={handleSubmit}>
        <FieldGroup>
          <Field data-invalid={fieldErrors.next ? true : undefined}>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              autoFocus
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                if (fieldErrors.next) setFieldErrors((prev) => ({ ...prev, next: undefined }))
              }}
              aria-invalid={fieldErrors.next ? true : undefined}
              aria-describedby="new-password-hint"
            />
            {fieldErrors.next ? (
              <FieldError id="new-password-hint">{fieldErrors.next}</FieldError>
            ) : (
              <FieldDescription id="new-password-hint">
                At least {MIN_PASSWORD_LENGTH} characters.
              </FieldDescription>
            )}
          </Field>

          <Field data-invalid={fieldErrors.confirm ? true : undefined}>
            <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value)
                if (fieldErrors.confirm) setFieldErrors((prev) => ({ ...prev, confirm: undefined }))
              }}
              aria-invalid={fieldErrors.confirm ? true : undefined}
              aria-describedby={fieldErrors.confirm ? "confirm-password-error" : undefined}
            />
            {fieldErrors.confirm ? (
              <FieldError id="confirm-password-error">{fieldErrors.confirm}</FieldError>
            ) : null}
          </Field>

          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <Field>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Updating…" : "Reset password"}
            </Button>
          </Field>
        </FieldGroup>
      </form>
    </AuthLayout>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordContent />
    </Suspense>
  )
}
