"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { downloadCardImage } from "@/lib/cardCanvas";

type Badge = {
  id: number;
  status: "pending_verification" | "active" | "expired" | "rejected";
  badgeNumber: string | null;
  academicYear: string | null;
  adminNote: string | null;
  paymentReference: string;
};

function formatBadgeNumberSpaced(badgeNumber: string | null): string {
  if (!badgeNumber) return "E S A - 0 0 0 0";
  const upper = badgeNumber.trim().toUpperCase();
  // Split characters and space them evenly like E S A - 1 3 3 0
  return upper
    .split("")
    .join(" ")
    .replace(/\s+-\s+/g, " - ")
    .replace(/\s+\/\s+/g, " / ");
}

export function BadgeSection({
  fullName,
  hasActiveBadge,
  badgeNumber,
  regNo,
  paybillNumber,
  accountNumber,
  paybillName,
  badgeFee = "300",
  legacyCardImageUrl,
}: {
  fullName: string;
  hasActiveBadge: boolean;
  badgeNumber: string | null;
  regNo?: string | null;
  paybillNumber?: string;
  accountNumber?: string;
  paybillName?: string;
  badgeFee?: string;
  /** Scan of physical membership card if linked from legacy roster */
  legacyCardImageUrl?: string | null;
}) {
  const router = useRouter();
  const [history, setHistory] = useState<Badge[]>([]);
  const [paymentReference, setPaymentReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"signature" | "executive" | "physical">(
    legacyCardImageUrl ? "physical" : "signature"
  );
  const [downloading, setDownloading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!hasActiveBadge || !badgeNumber) {
      setQrDataUrl(null);
      return;
    }
    const verifyUrl = `${window.location.origin}/verify/${encodeURIComponent(badgeNumber.trim().toUpperCase())}`;
    QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [hasActiveBadge, badgeNumber]);

  async function handleDownloadCard() {
    if (!hasActiveBadge) {
      const el = document.getElementById("membership-activation-box");
      el?.scrollIntoView({ behavior: "smooth" });
      const input = el?.querySelector("input");
      input?.focus();
      return;
    }
    setDownloading(true);
    try {
      if (viewMode === "physical" && legacyCardImageUrl) {
        // Direct download of original scanned card
        const a = document.createElement("a");
        a.href = legacyCardImageUrl;
        a.download = `ESA-Card-${(fullName || "Member").replace(/[^a-zA-Z0-9]/g, "-")}.png`;
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      await downloadCardImage({
        fullName,
        badgeNumber,
        hasActiveBadge,
        regNo,
        style: viewMode === "executive" ? "executive" : "signature",
      });
    } catch (err) {
      console.error("Failed to generate membership card:", err);
      alert("Could not generate card image. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    fetch("/api/badges?scope=mine")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (Array.isArray(rows)) setHistory(rows);
      })
      .catch(() => {});
  }, []);

  const pending = history.find((b) => b.status === "pending_verification");
  const lastRejected = !pending && history.find((b) => b.status === "rejected");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/badges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentReference }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      setPaymentReference("");
      setHistory((h) => [data, ...h]);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-6">
      {/* ─── 1. Bank Card Container ────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Membership Card
          </p>
          <div className="flex items-center gap-1 rounded-md bg-neutral-100 p-0.5 text-xs font-medium text-neutral-600">
            <button
              type="button"
              onClick={() => setViewMode("signature")}
              className={`rounded px-2.5 py-1 transition-colors ${
                viewMode === "signature"
                  ? "bg-white font-bold text-ink shadow-xs"
                  : "hover:text-ink"
              }`}
            >
              Signature Card
            </button>
            <button
              type="button"
              onClick={() => setViewMode("executive")}
              className={`rounded px-2.5 py-1 transition-colors ${
                viewMode === "executive"
                  ? "bg-white font-bold text-ink shadow-xs"
                  : "hover:text-ink"
              }`}
            >
              Executive Chip
            </button>
            {legacyCardImageUrl && (
              <button
                type="button"
                onClick={() => setViewMode("physical")}
                className={`rounded px-2.5 py-1 transition-colors ${
                  viewMode === "physical"
                    ? "bg-white font-bold text-ink shadow-xs"
                    : "hover:text-ink"
                }`}
              >
                Original Card Scan
              </button>
            )}
          </div>
        </div>

        {/* ─── Master Card Container (with Frosted Glass & Lock for Inactive Members) ── */}
        <div className="relative mx-auto w-full max-w-[520px] aspect-[85.6/54] overflow-hidden rounded-2xl border border-neutral-700/60 shadow-2xl">
          {/* Card Surface: blurred, dimmed & unclickable if !hasActiveBadge */}
          <div
            className={`h-full w-full transition-all duration-300 ${
              !hasActiveBadge
                ? "filter blur-[6.5px] brightness-[0.55] scale-[1.02] select-none pointer-events-none"
                : ""
            }`}
          >
            {/* 1. Physical Scanned Card View */}
            {viewMode === "physical" && legacyCardImageUrl ? (
              <div className="relative h-full w-full overflow-hidden bg-neutral-900">
                <img
                  src={legacyCardImageUrl}
                  alt={`${fullName}'s ESA membership card`}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : viewMode === "signature" ? (
              /* 2. Official Excom Signature Card (with Wireframe Logo Silhouette Watermark & Pill Fields) */
              <div className="relative h-full w-full select-none overflow-hidden bg-[#0c1017] p-4 sm:p-5 text-white">
            {/* Dark carbon diagonal grain texture */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  "radial-gradient(#ffffff 1px, transparent 1px), radial-gradient(#ffffff 1px, transparent 1px)",
                backgroundSize: "16px 16px",
                backgroundPosition: "0 0, 8px 8px",
              }}
            />

            {/* Glowing cyan and teal cybernetic flow ribbons */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full opacity-50"
              viewBox="0 0 500 315"
              fill="none"
            >
              <path
                d="M 0 315 Q 120 220, 260 265 T 500 230 L 500 315 Z"
                fill="url(#signatureCyanGlow)"
              />
              <path
                d="M 0 295 Q 150 230, 280 275 T 500 240"
                stroke="#38BDF8"
                strokeWidth="1.5"
                strokeOpacity="0.7"
                fill="none"
              />
              <path
                d="M 0 280 Q 140 215, 270 260 T 500 225"
                stroke="#00D2FF"
                strokeWidth="1.2"
                strokeOpacity="0.5"
                strokeDasharray="4 4"
                fill="none"
              />
              <path
                d="M 310 0 Q 390 55, 500 35"
                stroke="#38BDF8"
                strokeWidth="1.5"
                strokeOpacity="0.6"
                fill="none"
              />
              <path
                d="M 350 0 Q 420 45, 500 22"
                stroke="#00D2FF"
                strokeWidth="1"
                strokeOpacity="0.4"
                fill="none"
              />
              <defs>
                <linearGradient
                  id="signatureCyanGlow"
                  x1="0"
                  y1="220"
                  x2="500"
                  y2="315"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#0284C7" stopOpacity="0.35" />
                  <stop offset="60%" stopColor="#0F766E" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#0C1017" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>

            {/* Large ESA Logo Wireframe Silhouette Watermark (Center-Right) */}
            <div className="pointer-events-none absolute right-[-15px] top-[14%] w-[215px] sm:w-[250px] h-[215px] sm:h-[250px] opacity-[0.26] select-none">
              <img
                src="/brand/esa-wireframe-badge.svg"
                alt="ESA Crest Silhouette"
                className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.9)]"
              />
            </div>

            {/* Card Content Layout */}
            <div className="relative z-10 flex h-full flex-col justify-between">
              {/* Top Header Row */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-white/90 leading-tight">
                    ENGINEERING STUDENTS&apos;
                  </p>
                  <p className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-white/90 leading-tight">
                    ASSOCIATION
                  </p>
                </div>

                {/* Center Official Color Logo */}
                <div className="shrink-0 -mt-0.5">
                  <Image
                    src="/brand/logo.png"
                    alt="ESA-KU Crest"
                    width={48}
                    height={28}
                    priority
                    className="object-contain drop-shadow-md"
                  />
                </div>

                {/* Status Indicator Chip */}
                <div>
                  {hasActiveBadge ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[8px] sm:text-[9px] font-bold text-emerald-300 border border-emerald-400/40 shadow-xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[8px] sm:text-[9px] font-bold text-amber-300 border border-amber-400/30 shadow-xs">
                      Inactive
                    </span>
                  )}
                </div>
              </div>

              {/* Main Card Typography & White Pill Information Fields */}
              <div className="space-y-2 my-auto">
                <h2 className="text-lg sm:text-2xl font-black uppercase tracking-wider text-white drop-shadow-md">
                  MEMBERSHIP CARD
                </h2>

                {/* Member Name Field */}
                <div className="space-y-0.5 sm:space-y-1">
                  <p className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-widest text-neutral-300">
                    MEMBER NAME
                  </p>
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-7 rounded-full bg-white px-3 sm:px-4 py-1.5 sm:py-2 text-center shadow-md">
                      <p className="truncate text-[11px] sm:text-sm font-black uppercase tracking-wide text-neutral-900">
                        {fullName}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Member Number & ESA-KU Split Pills */}
                <div className="space-y-0.5 sm:space-y-1">
                  <p className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-widest text-neutral-300">
                    MEMBER NUMBER
                  </p>
                  <div className="grid grid-cols-12 gap-2">
                    {/* Left Member Number Pill */}
                    <div className="col-span-7 rounded-full bg-white px-2.5 sm:px-3 py-1.5 sm:py-2 text-center shadow-md">
                      <p className="truncate font-mono text-[10.5px] sm:text-sm font-black tracking-[0.16em] sm:tracking-[0.25em] text-neutral-900">
                        {formatBadgeNumberSpaced(badgeNumber)}
                      </p>
                    </div>
                    {/* Right ESA-KU Pill */}
                    <div className="col-span-5 rounded-full bg-white px-2.5 sm:px-3 py-1.5 sm:py-2 text-center shadow-md">
                      <p className="truncate font-mono text-[10.5px] sm:text-sm font-black tracking-[0.18em] sm:tracking-[0.22em] text-neutral-900">
                        E S A - K U
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom "I'M A PROUD MEMBER" Badge + Scannable QR Verification Tile */}
              <div className="relative flex items-center justify-center pt-0.5">
                <span className="inline-flex items-center rounded-full bg-black/90 border border-neutral-600 px-3.5 py-0.5 text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-widest text-white shadow-md">
                  I&apos;M A PROUD MEMBER
                </span>
                {hasActiveBadge && qrDataUrl && (
                  <div
                    className="absolute right-0 bottom-0 rounded-md bg-white p-1 shadow-lg ring-1 ring-white/30"
                    title="Scan to verify ESA membership"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`Verify ${badgeNumber}`}
                      className="h-11 w-11 sm:h-13 sm:w-13 block"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* 3. Executive EMV Smart Chip Card (Alternative View) */
          <div className="relative h-full w-full select-none overflow-hidden bg-gradient-to-tr from-[#0a1128] via-[#101f42] to-[#1c356e] p-5 sm:p-6 text-white">
            {/* Background subtle micro-circuit watermark pattern */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.06]"
              style={{
                backgroundImage:
                  "radial-gradient(#ffffff 1px, transparent 1px), radial-gradient(#ffffff 1px, transparent 1px)",
                backgroundSize: "20px 20px",
                backgroundPosition: "0 0, 10px 10px",
              }}
            />

            {/* Gloss reflection line across card */}
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/5 blur-2xl" />

            <div className="relative flex h-full flex-col justify-between">
              {/* Card Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-300">
                    Kenyatta University
                  </p>
                  <p className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                    Engineering Students Association
                  </p>
                  <p className="text-[9px] uppercase tracking-widest text-neutral-400">
                    School of Engineering & Architecture
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="rounded bg-white/10 p-1 backdrop-blur-xs">
                    <Image
                      src="/brand/logo.png"
                      alt="ESA"
                      width={38}
                      height={24}
                      className="object-contain"
                    />
                  </div>
                </div>
              </div>

              {/* Middle Section: Smart Chip & Contactless Waves */}
              <div className="my-auto flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {/* Realistic EMV Gold Smart Chip */}
                  <div className="relative h-7 w-9 sm:h-8 sm:w-11 rounded bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 border border-amber-600/60 shadow-inner overflow-hidden">
                    <div className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-amber-700/50" />
                    <div className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-amber-700/50" />
                    <div className="absolute inset-1 rounded-xs border border-amber-700/40" />
                  </div>

                  {/* Contactless waves icon */}
                  <svg
                    className="h-5 w-5 text-white/50"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" d="M8.5 16.5a5 5 0 010-9" />
                    <path strokeLinecap="round" d="M12 19a8.5 8.5 0 000-14" />
                    <path strokeLinecap="round" d="M15.5 21.5a12 12 0 000-19" />
                  </svg>
                </div>

                {/* Status Indicator */}
                {hasActiveBadge ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] sm:text-xs font-bold text-emerald-300 border border-emerald-400/30">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Active Member
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] sm:text-xs font-bold text-amber-300 border border-amber-400/30">
                    Inactive
                  </span>
                )}
              </div>

              {/* Card Footer: Member Name & Badge Number */}
              <div className="space-y-1">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[9px] uppercase tracking-widest text-neutral-400 font-semibold">
                      Member Name
                    </p>
                    <p className="truncate font-mono text-sm sm:text-base font-bold tracking-wider text-white uppercase drop-shadow-sm">
                      {fullName}
                    </p>
                  </div>

                  {regNo && (
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-widest text-neutral-400 font-semibold">
                        Reg No.
                      </p>
                      <p className="font-mono text-xs sm:text-sm font-bold text-neutral-200">
                        {regNo}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-1.5 text-[9px] sm:text-[10px] text-neutral-300">
                  <span className="font-mono tracking-widest">
                    {hasActiveBadge && badgeNumber
                      ? `NO. ${badgeNumber}`
                      : "MEMBERSHIP CARD"}
                  </span>
                  <span className="tracking-wider uppercase text-neutral-400">
                    Valid: 2026/2027 Academic Year
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
          </div>

          {/* Frosted Glass Overlay with Lock or Pending Verification badge */}
          {!hasActiveBadge && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 sm:p-6 text-center bg-black/45 backdrop-blur-xs select-none">
              {pending ? (
                <div className="space-y-2 max-w-[340px]">
                  <div className="mx-auto flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 shadow-lg shadow-amber-500/10 backdrop-blur-md">
                    <svg className="h-5 w-5 sm:h-6 sm:w-6 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
                      Verification In Progress
                    </span>
                    <h4 className="mt-1.5 text-xs sm:text-sm font-extrabold text-white tracking-wide">
                      M-Pesa Code Submitted
                    </h4>
                    <p className="mt-1 text-[10.5px] sm:text-xs text-neutral-300 leading-relaxed">
                      Reference <span className="font-mono font-bold text-amber-200">{pending.paymentReference}</span> is being verified by Treasury. Your card and official number will unlock once approved.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 sm:space-y-2.5 max-w-[360px]">
                  <div className="mx-auto flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-neutral-900/80 border border-neutral-700/80 text-amber-400 shadow-xl backdrop-blur-md">
                    <svg className="h-5 w-5 sm:h-6 sm:w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-800/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-300 border border-neutral-700">
                      Membership Card Locked
                    </span>
                    <h4 className="mt-1 text-xs sm:text-sm font-extrabold text-white tracking-wide">
                      Official Pass Preview
                    </h4>
                    <p className="mt-1 text-[10.5px] sm:text-xs text-neutral-300 leading-relaxed px-2">
                      Activate your annual ESA membership to reveal your verified card, official number & downloadable pass.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById("membership-activation-box");
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth" });
                        const input = el.querySelector("input");
                        input?.focus();
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-1.5 sm:py-2 text-xs font-bold text-white shadow-lg hover:bg-accent/90 active:scale-95 transition-all cursor-pointer"
                  >
                    <span>Activate via M-Pesa (KES {badgeFee})</span>
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ─── Card Action Toolbar (Download & Offline Save) ─────────── */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 max-w-[520px] mx-auto px-1">
          <div className="flex items-center gap-1.5 text-xs text-neutral-500">
            {hasActiveBadge ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-neutral-700 font-medium">Verified Digital Pass</span>
              </>
            ) : pending ? (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                <span className="text-amber-700 font-medium">Pending Treasury Approval</span>
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-neutral-400" />
                <span>Locked Preview</span>
              </>
            )}
          </div>

          {hasActiveBadge ? (
            <div className="flex items-center gap-2">
              {badgeNumber && (
                <Link
                  href={`/verify/${encodeURIComponent(badgeNumber.trim().toUpperCase())}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
                  title="Open public verification page for this membership badge"
                >
                  <span>Verify Page ↗</span>
                </Link>
              )}
              <button
                type="button"
                onClick={handleDownloadCard}
                disabled={downloading}
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-bold text-neutral-800 shadow-xs hover:bg-neutral-50 hover:border-neutral-400 active:scale-[0.98] transition-all disabled:opacity-50"
                title="Download high-resolution card for offline wallet or printing"
              >
                {downloading ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-400 border-t-accent" />
                    <span>Generating Card...</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="h-3.5 w-3.5 text-accent"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                      />
                    </svg>
                    <span>Download Card (PNG)</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById("membership-activation-box");
                el?.scrollIntoView({ behavior: "smooth" });
                const input = el?.querySelector("input");
                input?.focus();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-100 px-3.5 py-1.5 text-xs font-medium text-neutral-500 hover:bg-neutral-200/80 transition-all cursor-pointer"
              title="Activate your membership to unlock card download"
            >
              <svg className="h-3.5 w-3.5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>Download Locked</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── 2. Activation / Payment Box (Shown when not active) ──────────── */}
      {!hasActiveBadge && (
        <div id="membership-activation-box" className="card p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-ink">Activate Membership Card</h3>
            <p className="mt-0.5 text-xs sm:text-sm text-neutral-600">
              Pay the annual membership fee via M-Pesa to activate your official card.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-neutral-50 px-4 py-3.5 border border-neutral-200">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 uppercase">
                  Lipa na M-Pesa
                </span>
                <span className="text-xs font-bold text-ink uppercase tracking-wider">Paybill</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p className="text-xs text-neutral-500">
                  Business No: <strong className="font-mono text-base text-ink">{paybillNumber || "625625"}</strong>
                </p>
                <p className="text-xs text-neutral-500">
                  Account No: <strong className="font-mono text-base text-accent">{accountNumber || "01521260661100"}</strong>
                </p>
              </div>
              <p className="text-[11px] font-medium text-neutral-500">{paybillName || "ESA Kenyatta University"}</p>
            </div>
            <div className="border-t sm:border-t-0 sm:border-l border-neutral-200 pt-2 sm:pt-0 sm:pl-4 text-left sm:text-right">
              <p className="text-xs font-semibold text-neutral-500">Annual Membership</p>
              <p className="text-xl font-black text-accent">KES {badgeFee}</p>
              <span className="text-[10px] text-neutral-400">1 Academic Year</span>
            </div>
          </div>

          <div className="rounded-lg bg-neutral-100/70 p-3 text-xs text-neutral-600 space-y-1 border border-neutral-200/60">
            <p className="font-semibold text-ink">Payment Instructions:</p>
            <p>1. Open M-Pesa → Lipa na M-Pesa → <strong>Paybill</strong></p>
            <p>2. Enter Business No: <strong className="font-mono">{paybillNumber || "625625"}</strong></p>
            <p>3. Enter Account No: <strong className="font-mono">{accountNumber || "01521260661100"}</strong></p>
            <p>4. Enter Amount: <strong>KES {badgeFee}</strong>, complete payment, and paste the confirmation SMS code below.</p>
          </div>

          {pending ? (
            <div className="rounded-lg border border-flag/30 bg-flag-soft p-3 text-xs sm:text-sm text-flag">
              Application submitted with code <strong>{pending.paymentReference}</strong>. An ESA admin will verify it shortly.
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              {lastRejected && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs sm:text-sm text-red-700">
                  Your last code was not approved
                  {lastRejected.adminNote ? `: ${lastRejected.adminNote}` : "."} Please check your M-Pesa SMS and resubmit below.
                </p>
              )}
              <div>
                <label className="field-label" htmlFor="paymentReference">
                  M-Pesa Confirmation Code
                </label>
                <input
                  id="paymentReference"
                  required
                  minLength={8}
                  maxLength={15}
                  className="field-input font-mono uppercase tracking-wider font-semibold"
                  placeholder="e.g. SLK89PQ21"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value.toUpperCase())}
                />
              </div>
              {error && <p className="text-xs sm:text-sm text-red-600">{error}</p>}
              <button type="submit" disabled={loading} className="btn-primary w-full !text-xs sm:!text-sm">
                {loading ? "Submitting..." : "Submit for Verification"}
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
