"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";

export default function VerifyBadgeLookupPage() {
  const router = useRouter();
  const [code, setCode] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    const normalized = clean.startsWith("ESA-") ? clean : `ESA-${clean}`;
    router.push(`/verify/${encodeURIComponent(normalized)}`);
  }

  return (
    <main className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-block">
            <Image src="/brand/logo.png" alt="ESA-KU" width={72} height={42} className="mx-auto" />
          </Link>
          <p className="text-[11px] font-bold uppercase tracking-widest text-accent">
            Engineering Students Association · Kenyatta University
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Verify Membership Badge
          </h1>
          <p className="text-xs text-neutral-500">
            Scan a member&apos;s QR code or enter their official ESA membership number below to verify active status.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          <div>
            <label className="field-label" htmlFor="badgeNumber">
              ESA Membership Number
            </label>
            <input
              id="badgeNumber"
              required
              placeholder="e.g. ESA-0562"
              className="field-input font-mono text-base uppercase tracking-wider font-bold text-center"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary w-full">
            Verify Membership
          </button>
        </form>

        <div className="text-center">
          <Link href="/" className="text-xs font-semibold text-neutral-500 hover:text-ink hover:underline">
            ← Back to ESA Platform
          </Link>
        </div>
      </div>
    </main>
  );
}
