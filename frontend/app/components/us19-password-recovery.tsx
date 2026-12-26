"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { Check, CircleAlert, LockKeyhole, Mail } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api";
import { cx } from "@/lib/cx";
import { TONE_BADGE, TONE_TEXT } from "@/lib/tones";
import { Button, Card, FieldError, FieldHint, Input, Label, Message, buttonClasses } from "@/components/ui";

type ForgotStatus = "form" | "sent" | "failed";
type ResetStatus = "form" | "success" | "expired";

/**
 * Exact generic body the API returns for every invalid single-use link
 * (docs/api-contract-us18-us19.md §1). Only this message means "dead link";
 * every other 400 is a policy message shown inline.
 */
const RESET_LINK_INVALID_MESSAGE =
  "This password reset link is invalid or has expired.";

/** US19 policy: 12-128 Unicode code points after NFKC, no character classes. */
const PASSWORD_MIN_CODE_POINTS = 12;
const PASSWORD_MAX_CODE_POINTS = 128;

/** Use the API's message; non-API failures get the generic fallback. */
function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Code points are counted after NFKC so emoji count once and equivalents agree. */
function passwordCodePointLength(password: string): number {
  return [...password.normalize("NFKC")].length;
}

/** Client copy of the API policy messages; the API remains the source of truth. */
function passwordPolicyError(password: string): string | null {
  const length = passwordCodePointLength(password);
  if (length < PASSWORD_MIN_CODE_POINTS) {
    return "Password must be at least 12 characters";
  }
  if (length > PASSWORD_MAX_CODE_POINTS) {
    return "Password must be at most 128 characters";
  }
  return null;
}

/** Small uppercase overline inside a card (T9). */
const OVERLINE = "text-xs font-semibold uppercase tracking-caps text-muted";
/** Recovery titles are a brand moment, so they use the display serif (T1). */
const TITLE = "mt-4 font-display text-4xl font-normal leading-tight text-brand-navy";
const DESCRIPTION = "mt-3 text-sm text-muted";
const FOOTER = "mt-8 text-xs text-muted";

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <header className="flex h-20 items-center border-b border-edge bg-surface px-4 sm:px-6 lg:px-8">
        <Link href="/" className="inline-flex items-center gap-3 text-brand-navy transition-opacity hover:opacity-80" aria-label="Raf Consult home">
          <Image
            src="/raf-consult-logo.png"
            alt="Raf Consult logo"
            width={468}
            height={389}
            priority
            className="h-12 w-auto object-contain"
          />
          <span className="text-xl font-semibold">Raf Consult</span>
        </Link>
      </header>
      <section className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-12">{children}</section>
    </main>
  );
}

/** Circular icon well above the title of a form state. */
function HeadingIcon({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex size-12 items-center justify-center rounded-full border border-edge bg-canvas text-brand-navy [&_svg]:size-6">
      {children}
    </span>
  );
}

/** Result row: tone icon well + short status label. */
function StatusRow({ failed = false, children }: { failed?: boolean; children: ReactNode }) {
  const tone = failed ? "danger" : "success";
  return (
    <div className="flex items-center gap-3">
      <span className={cx("inline-flex size-11 shrink-0 items-center justify-center rounded-full [&_svg]:size-6", TONE_BADGE[tone])}>
        {failed ? <CircleAlert aria-hidden="true" /> : <Check aria-hidden="true" />}
      </span>
      <span className={cx("text-sm font-semibold", TONE_TEXT[tone])}>{children}</span>
    </div>
  );
}

const CARD = "w-full max-w-lg p-6 sm:p-12";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<ForgotStatus>("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const cleanEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setBusy(true);
    try {
      await apiRequest<void>("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail }),
      });
      setStatus("sent");
    } catch (error) {
      setStatus("failed");
      setError(apiErrorMessage(error, "We could not process your request. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <Card padded={false} className={CARD} aria-live="polite">
        {status === "form" && (
          <>
            <HeadingIcon><Mail aria-hidden="true" /></HeadingIcon>
            <h1 className={TITLE}>Forgot Your Password?</h1>
            <p className={DESCRIPTION}>
              Enter the email address linked to your Raf Consult account. We will send you a secure link to reset your password.
            </p>
            <form className="mt-6" onSubmit={submit}>
              <Label htmlFor="recovery-email" required className="mb-2">Email Address</Label>
              <Input
                id="recovery-email"
                type="email"
                autoComplete="email"
                placeholder="you@rafconsult.my"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                invalid={Boolean(error)}
                aria-describedby={error ? "recovery-email-error" : undefined}
              />
              {error && (
                <div role="alert">
                  <FieldError id="recovery-email-error">{error}</FieldError>
                </div>
              )}
              <Button type="submit" className="mt-6 w-full" loading={busy}>
                {busy ? "Sending Reset Link…" : "Send Reset Link"}
              </Button>
            </form>
            <p className={FOOTER}>Need help? Contact your system administrator.</p>
          </>
        )}

        {status === "sent" && (
          <>
            <StatusRow>Reset request submitted</StatusRow>
            <h1 className={TITLE}>Check Your Email</h1>
            <p className={DESCRIPTION}>
              If an account is registered with this email address, a password reset link will be sent to you. The link is valid for 15 minutes.
            </p>
            <div className="mt-6 rounded-tile border border-edge bg-canvas p-4">
              <span className={OVERLINE}>Email Address</span>
              <strong className="mt-1 block text-sm font-semibold break-all text-ink">{email.trim()}</strong>
              <p className="mt-2 text-xs text-muted">Please check your inbox and spam folder. Open the link in the email to choose a new password.</p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={() => setStatus("form")}>Send Another Link</Button>
            </div>
            <p className={FOOTER}>Raf Consult · Project Management System</p>
          </>
        )}

        {status === "failed" && (
          <>
            <StatusRow failed>Unable to request reset link</StatusRow>
            <h1 className={TITLE}>Something Went Wrong</h1>
            <p className={DESCRIPTION}>{error || "The reset request could not be completed. Please try again."}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => { setStatus("form"); setError(""); }}>Try Again</Button>
            </div>
            <p className={FOOTER}>Raf Consult · Project Management System</p>
          </>
        )}
      </Card>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [status, setStatus] = useState<ResetStatus>(() => (token ? "form" : "expired"));
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!token) {
      setStatus("expired");
      return;
    }
    const policyMessage = passwordPolicyError(password);
    if (policyMessage) {
      setError(policyMessage);
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match. Please check and try again.");
      return;
    }

    setBusy(true);
    try {
      await apiRequest<void>("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword: password }),
      });
      setStatus("success");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      const apiMessage = apiErrorMessage(
        error,
        "We could not update your password. Please check the link and try again.",
      );
      // Only the API's exact generic message means the link is expired/used/
      // unknown/inactive; policy messages and 403/5xx stay inline.
      if (error instanceof ApiError && error.status === 400 && apiMessage === RESET_LINK_INVALID_MESSAGE) {
        setStatus("expired");
      } else {
        setError(apiMessage);
      }
    } finally {
      setBusy(false);
    }
  }

  const describedBy = ["new-password-hint", error ? "reset-password-error" : null].filter(Boolean).join(" ");

  return (
    <AuthShell>
      <Card padded={false} className={CARD} aria-live="polite">
        {status === "form" && (
          <>
            <HeadingIcon><LockKeyhole aria-hidden="true" /></HeadingIcon>
            <h1 className={TITLE}>Create a New Password</h1>
            <p className={DESCRIPTION}>Choose a new password for your Raf Consult account. Your reset link is valid for 15 minutes.</p>
            <form className="mt-6 space-y-4" onSubmit={submit}>
              <div>
                <Label htmlFor="new-password" required className="mb-2">New Password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter your new password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  aria-describedby={describedBy}
                />
                <FieldHint id="new-password-hint">
                  Use 12–128 characters. Spaces, emoji and long passphrases are allowed. There are no uppercase, number or symbol requirements.
                </FieldHint>
              </div>
              <div>
                <Label htmlFor="confirm-password" required className="mb-2">Confirm New Password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter your password again"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  aria-describedby={error ? "reset-password-error" : undefined}
                />
              </div>
              {error && (
                <Message tone="error">
                  <span id="reset-password-error">{error}</span>
                </Message>
              )}
              <Button type="submit" className="mt-2 w-full" loading={busy}>
                {busy ? "Updating Password…" : "Reset Password"}
              </Button>
            </form>
          </>
        )}

        {status === "success" && (
          <>
            <StatusRow>Password updated</StatusRow>
            <h1 className={TITLE}>Your Password Has Been Reset</h1>
            <p className={DESCRIPTION}>Your password has been changed successfully. You can now sign in using your new password.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className={buttonClasses()} href="/login">Log In</Link>
            </div>
          </>
        )}

        {status === "expired" && (
          <>
            <StatusRow failed>Reset link expired or invalid</StatusRow>
            <h1 className={TITLE}>This Link Is No Longer Valid</h1>
            <p className={DESCRIPTION}>Password reset links are valid for 15 minutes and can only be used once. Please request a new link to continue.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className={buttonClasses()} href="/forgot-password">Request a New Link</Link>
            </div>
          </>
        )}

        <p className={FOOTER}>Raf Consult · Project Management System</p>
      </Card>
    </AuthShell>
  );
}
