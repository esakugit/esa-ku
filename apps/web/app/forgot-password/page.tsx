"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; emailDelivered?: boolean } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      setResult({
        message: data.message,
        emailDelivered: data.emailDelivered,
      });
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <Image src="/brand/logo.png" alt="ESA-KU" width={64} height={37} className="mb-4" />
      <h1 className="mb-1 text-2xl font-bold text-ink">Forgot password</h1>
      <p className="mb-6 text-sm text-neutral-500">
        Enter the university email you signed up with. We&apos;ll email you a reset link and notify ESA admins in case you need direct assistance.
      </p>

      {result ? (
        <div className="card space-y-4 p-5">
          <div
            className={`rounded-lg border p-3.5 text-sm ${
              result.emailDelivered === false
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <p className="font-semibold">
              {result.emailDelivered === false
                ? "Request logged — ESA Admin alerted"
                : "Reset request sent"}
            </p>
            <p className="mt-1 text-xs leading-relaxed">{result.message}</p>
          </div>

          <p className="text-xs text-neutral-500">
            Didn&apos;t receive the email? Contact ESA Support at{" "}
            <a href="mailto:esa.kenyattauniv@gmail.com" className="font-semibold text-accent underline">
              esa.kenyattauniv@gmail.com
            </a>{" "}
            — an ESA administrator can already see your request in the Admin Console and share your recovery link directly.
          </p>

          <div className="flex gap-2">
            <Link href="/login" className="btn-primary flex-1 text-center text-sm">
              Back to log in
            </Link>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setError(null);
              }}
              className="btn-secondary text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          <div>
            <label className="field-label" htmlFor="email">
              University email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="e.g. 6153.2023@students.ku.ac.ke"
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Sending reset link..." : "Send password reset link"}
          </button>

          <p className="text-center text-sm text-neutral-500">
            Remembered your password?{" "}
            <Link href="/login" className="text-accent underline">
              Log in
            </Link>
          </p>
        </form>
      )}
    </main>
  );
}
