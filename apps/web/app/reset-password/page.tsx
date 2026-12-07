"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [checking, setChecking] = useState(true);
  const [tokenInfo, setTokenInfo] = useState<{
    valid: boolean;
    fullName?: string;
    email?: string;
    error?: string;
  } | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenInfo({ valid: false, error: "Missing password reset token." });
      setChecking(false);
      return;
    }

    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((data) => setTokenInfo(data))
      .catch(() => setTokenInfo({ valid: false, error: "Could not verify reset link." }))
      .finally(() => setChecking(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to reset password.");
        return;
      }
      setDone(true);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <Image src="/brand/logo.png" alt="ESA-KU" width={64} height={37} className="mb-4" />
      <h1 className="mb-1 text-2xl font-bold text-ink">Set a new password</h1>
      <p className="mb-6 text-sm text-neutral-500">
        Choose a strong new password (at least 8 characters) for your ESA account.
      </p>

      {checking ? (
        <div className="card p-6 text-center text-sm text-neutral-500">
          Verifying your reset link...
        </div>
      ) : done ? (
        <div className="card space-y-4 p-5">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
            <p className="font-semibold">Password updated</p>
            <p className="mt-1 text-xs">Your password has been reset. You can now sign in with your new password.</p>
          </div>
          <Link href="/login" className="btn-primary block w-full text-center">
            Go to log in
          </Link>
        </div>
      ) : !tokenInfo?.valid ? (
        <div className="card space-y-4 p-5">
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <p className="font-semibold">Invalid or expired link</p>
            <p className="mt-1 text-xs">{tokenInfo?.error || "Please request a new password reset link."}</p>
          </div>
          <div className="flex gap-2">
            <Link href="/forgot-password" className="btn-primary flex-1 text-center text-sm">
              Request new link
            </Link>
            <Link href="/login" className="btn-secondary text-sm">
              Log in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          {tokenInfo.email && (
            <div className="rounded-lg bg-neutral-50 border border-neutral-200 px-3 py-2 text-xs text-neutral-600">
              Resetting password for <strong className="text-ink">{tokenInfo.fullName}</strong> ({tokenInfo.email})
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="password">
              New password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="confirmPassword">
              Confirm new password
            </label>
            <input
              id="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="field-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? "Updating password..." : "Update password"}
          </button>
        </form>
      )}
    </main>
  );
}
