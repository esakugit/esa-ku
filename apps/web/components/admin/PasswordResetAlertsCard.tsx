"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/Toast";

type ResetRequestRow = {
  id: number;
  userId: number;
  status: "pending" | "used" | "cancelled";
  emailDelivered: boolean;
  emailError: string | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  isExpired: boolean;
  resetPath: string;
  user: {
    id: number;
    fullName: string;
    email: string;
    regNo: string | null;
  };
};

export function PasswordResetAlertsCard({ onCountChange }: { onCountChange?: (pendingCount: number) => void }) {
  const { success, error, info } = useToast();
  const [rows, setRows] = useState<ResetRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showResolved, setShowResolved] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/admin/password-resets");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setRows(data);
        const activePending = data.filter((r: ResetRequestRow) => r.status === "pending" && !r.isExpired).length;
        onCountChange?.(activePending);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copyResetLink(resetPath: string, name: string) {
    const fullUrl = `${window.location.origin}${resetPath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      success("Recovery link copied", `Share this link directly with ${name} (valid 2 hours).`);
    } catch {
      prompt(`Copy password recovery link for ${name}:`, fullUrl);
    }
  }

  async function regenerateAndSend(userId: number, name: string, sendEmail: boolean) {
    setBusyId(userId);
    try {
      const res = await fetch("/api/admin/password-resets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, sendEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        error("Could not create reset link", data.error || "Please try again.");
        return;
      }
      if (sendEmail && data.emailDelivered) {
        success("Fresh reset email sent", `Dispatched to ${data.user?.email}.`);
      } else if (sendEmail && !data.emailDelivered) {
        error("Email delivery failed again", data.emailError || "Copy the recovery link below instead.");
      } else {
        await copyResetLink(data.resetPath, name);
      }
      load();
    } catch {
      error("Network error", "Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function dismissRequest(id: number) {
    setBusyId(id);
    try {
      await fetch(`/api/admin/password-resets?id=${id}`, { method: "DELETE" });
      info("Reset request cancelled");
      load();
    } finally {
      setBusyId(null);
    }
  }

  const activeRows = rows.filter((r) => r.status === "pending" && !r.isExpired);
  const failedActiveCount = activeRows.filter((r) => !r.emailDelivered).length;
  const visibleRows = showResolved ? rows : activeRows;

  return (
    <div
      className={`card p-5 space-y-4 ${
        failedActiveCount > 0 ? "border-red-300 bg-red-50/30" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-ink">Password Reset Alerts & Recovery</h3>
            {activeRows.length > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  failedActiveCount > 0
                    ? "bg-red-100 text-red-700"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {activeRows.length} Active{failedActiveCount > 0 ? ` · ${failedActiveCount} Email Failed` : ""}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Tracks student password reset requests and SMTP delivery. If an email fails, copy the recovery link and send it directly to the student.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            className="text-xs font-medium text-neutral-600 hover:text-ink hover:underline"
          >
            {showResolved ? "Active only" : `Show history (${rows.length})`}
          </button>
          <button
            type="button"
            onClick={load}
            className="text-xs font-semibold text-accent hover:underline"
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-neutral-400">Checking password reset requests...</p>
      ) : visibleRows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-200 bg-white/60 p-4 text-center text-xs text-neutral-400">
          No pending password reset requests.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {visibleRows.map((r) => {
            const isActive = r.status === "pending" && !r.isExpired;
            return (
              <li
                key={r.id}
                className={`rounded-xl border p-3.5 text-xs bg-white space-y-2 ${
                  isActive && !r.emailDelivered ? "border-red-200" : "border-neutral-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">
                      {r.user.fullName}{" "}
                      <span className="font-normal text-neutral-500">({r.user.email})</span>
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Requested{" "}
                      {new Date(r.createdAt).toLocaleString("en-KE", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {r.user.regNo ? ` · ${r.user.regNo}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.emailDelivered ? (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        ✉ Email Delivered
                      </span>
                    ) : (
                      <span className="rounded-full bg-red-100 border border-red-200 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        ⚠ Email Failed
                      </span>
                    )}

                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        r.status === "used"
                          ? "bg-emerald-100 text-emerald-800"
                          : r.status === "cancelled" || r.isExpired
                          ? "bg-neutral-100 text-neutral-500"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {r.isExpired ? "Expired" : r.status}
                    </span>
                  </div>
                </div>

                {!r.emailDelivered && r.emailError && (
                  <p className="rounded-md bg-red-50 border border-red-100 px-2.5 py-1.5 font-mono text-[11px] text-red-700 break-all">
                    SMTP Error: {r.emailError}
                  </p>
                )}

                {isActive && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => copyResetLink(r.resetPath, r.user.fullName)}
                      className="btn-primary !py-1.5 !px-3 !text-xs"
                    >
                      📋 Copy Recovery Link
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.userId}
                      onClick={() => regenerateAndSend(r.userId, r.user.fullName, true)}
                      className="btn-secondary !py-1.5 !px-3 !text-xs"
                    >
                      ↻ Retry Email
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => dismissRequest(r.id)}
                      className="text-xs font-medium text-neutral-500 hover:text-red-600 hover:underline ml-auto"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
