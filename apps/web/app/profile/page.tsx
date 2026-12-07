import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isEsaAdmin } from "@/lib/roles";
import { db, clubAdmins } from "@esa/db";
import { eq } from "drizzle-orm";
import { SignOutButton } from "@/components/SignOutButton";
import { InstitutionalHeader } from "@/components/InstitutionalHeader";
import { InstitutionalFooter } from "@/components/InstitutionalFooter";
import { BadgeSection } from "@/components/BadgeSection";
import { PushSubscribeToggle } from "@/components/PushSubscribeToggle";
import { ChangePasswordCard } from "@/components/ChangePasswordCard";
import { env } from "@/lib/env";
import { DEFAULT_FOOTER } from "@/lib/settings-defaults";

const ROLE_LABELS: Record<string, string> = {
  student: "Student",
  class_rep: "Class Rep",
  club_admin: "Club Admin",
  esa_admin: "ESA Admin",
  super_admin: "Super Admin",
};

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")).toUpperCase();
}

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  let managedClubs: { id: number; name: string; slug: string }[] = [];
  if (user.role === "club_admin") {
    const adminRows = await db.query.clubAdmins.findMany({
      where: eq(clubAdmins.userId, user.id),
      with: { club: true },
    });
    managedClubs = adminRows.map((r) => r.club);
  }

  let footerSettings = DEFAULT_FOOTER;
  try {
    const row = await db.query.platformSettings.findFirst({
      where: (s, { eq: eqOp }) => eqOp(s.key, "footer"),
    });
    if (row) {
      footerSettings = { ...DEFAULT_FOOTER, ...JSON.parse(row.value) };
    }
  } catch {
    // Fallback to defaults/env
  }

  const paybillNumber = footerSettings.paybillNumber || env.NEXT_PUBLIC_ESA_PAYBILL_NUMBER;
  const accountNumber = footerSettings.accountNumber || env.NEXT_PUBLIC_ESA_ACCOUNT_NUMBER;
  const paybillName = footerSettings.paybillName || env.NEXT_PUBLIC_ESA_PAYBILL_NAME;
  const badgeFee = footerSettings.badgeFee || env.NEXT_PUBLIC_ESA_BADGE_FEE;

  return (
    <div className="min-h-screen bg-surface flex flex-col font-sans text-ink">
      <InstitutionalHeader user={user} showAdmin={isEsaAdmin(user)} />
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Profile
          </h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          <div className="lg:col-span-2 space-y-6">
            {/* User Identity Card */}
            <div className="card p-6 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="flex h-16 w-16 flex-none items-center justify-center rounded-lg bg-neutral-900 text-lg font-bold text-white shadow-xs">
                {initials(user.fullName)}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold text-ink">{user.fullName}</h2>
                <p className="truncate text-xs text-neutral-500">{user.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="badge-pill !text-xs font-semibold">
                    {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                  {user.regNo && (
                    <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-xs text-neutral-700">
                      {user.regNo}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Society Leadership Access Card (for Club Admins) */}
            {managedClubs.length > 0 && (
              <div className="card p-5 border-amber-200 bg-amber-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🏛</span>
                    <h3 className="text-sm font-bold text-ink">Society Leadership Access</h3>
                  </div>
                  <span className="badge-pill !text-[11px] !bg-amber-100 !text-amber-800">Club Admin</span>
                </div>
                <p className="text-xs text-neutral-600">
                  You are authorized by ESA Super Admin to create events and manage postings for your chapter:
                </p>
                <div className="space-y-2">
                  {managedClubs.map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-lg bg-white p-3 border border-amber-200/60 shadow-xs">
                      <span className="text-xs font-bold text-ink">{c.name}</span>
                      <Link href={`/clubs/${c.slug}`} className="btn-primary !py-1 !px-3 !text-xs font-semibold">
                        Post Events →
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Class Rep Access Card */}
            {user.role === "class_rep" && (
              <div className="card p-5 border-emerald-200 bg-emerald-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">📅</span>
                    <h3 className="text-sm font-bold text-ink">Class Representative Access</h3>
                  </div>
                  <span className="badge-pill !text-[11px] !bg-emerald-100 !text-emerald-800">Class Rep</span>
                </div>
                <p className="text-xs text-neutral-600">
                  You are authorized to update and edit lecture schedules for your cohort whenever changes occur:
                </p>
                <Link href="/timetable" className="btn-primary !py-2 !px-4 !text-xs font-semibold inline-block">
                  Update Class Timetable →
                </Link>
              </div>
            )}

            {/* Academic Profile setup banner (students only) */}
            {!user.profileComplete && !isEsaAdmin(user) && (
              <div className="card flex items-center justify-between gap-4 border-flag/30 bg-flag-soft p-5">
                <div>
                  <p className="text-sm font-semibold text-ink">Academic Profile</p>
                  <p className="mt-0.5 text-xs text-neutral-600">
                    Set your department and study year to access timetables and course materials.
                  </p>
                </div>
                <Link href="/complete-profile" className="btn-primary !text-xs whitespace-nowrap">
                  Set Details
                </Link>
              </div>
            )}

            {/* Large Bank Card Geometry Membership Badge */}
            <BadgeSection
              fullName={user.fullName}
              hasActiveBadge={user.hasActiveBadge || isEsaAdmin(user)}
              badgeNumber={user.badgeNumber || (isEsaAdmin(user) ? "ESA/ADMIN/01" : null)}
              regNo={user.regNo}
              paybillNumber={paybillNumber}
              accountNumber={accountNumber}
              paybillName={paybillName}
              badgeFee={badgeFee}
              legacyCardImageUrl={user.legacyCardImageUrl}
            />

            {(user.hasActiveBadge || isEsaAdmin(user)) && (
              <div className="card p-6">
                <h3 className="text-sm font-bold text-ink">Push Notifications</h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Receive timetable reminders and official notice alerts directly on your device.
                </p>
                <div className="mt-4">
                  <PushSubscribeToggle />
                </div>
              </div>
            )}

            <ChangePasswordCard />
          </div>

          {/* Right sidebar */}
          <div className="space-y-6">
            <div>
              <SectionLabel>{isEsaAdmin(user) ? "Account Details" : "Student Details"}</SectionLabel>
              <div className="card divide-y divide-neutral-100">
                {isEsaAdmin(user) ? (
                  <>
                    <DetailRow label="Role" value={ROLE_LABELS[user.role] ?? user.role} good />
                    <DetailRow
                      label="Email"
                      value={user.email}
                      good={Boolean(user.emailVerifiedAt)}
                    />
                    <DetailRow label="Access" value="Full System Authority" good />
                  </>
                ) : (
                  <>
                    <DetailRow label="Registration No." value={user.regNo ?? "Pending Setup"} muted={!user.regNo} />
                    <DetailRow
                      label="Email"
                      value={user.emailVerifiedAt ? "Verified" : "Unverified"}
                      good={Boolean(user.emailVerifiedAt)}
                    />
                    <DetailRow
                      label="Membership Card"
                      value={user.hasActiveBadge ? `Active (${user.badgeNumber})` : "Inactive"}
                      good={user.hasActiveBadge}
                    />
                  </>
                )}
              </div>
            </div>

            <div>
              <SectionLabel>Account</SectionLabel>
              <div className="card divide-y divide-neutral-100 overflow-hidden">
                {isEsaAdmin(user) && <SettingsRow href="/admin" label="Admin Console" />}
                {user.profileComplete && !isEsaAdmin(user) && (
                  <SettingsRow href="/complete-profile" label="Update Academic Details" />
                )}
                <SignOutButton variant="row" />
              </div>
            </div>
          </div>
        </div>
      </main>
      <InstitutionalFooter />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">{children}</p>;
}

function DetailRow({ label, value, muted, good }: { label: string; value: string; muted?: boolean; good?: boolean }) {
  return (
    <div className="flex items-center justify-between px-5 py-3 text-xs">
      <span className="text-neutral-500 font-medium">{label}</span>
      <span
        className={
          "font-semibold " +
          (muted ? "text-neutral-400" : good === true ? "text-brandgreen" : good === false ? "text-flag" : "text-ink")
        }
      >
        {value}
      </span>
    </div>
  );
}

function SettingsRow({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="flex items-center justify-between px-5 py-3 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50">
      {label}
      <span aria-hidden className="text-neutral-400 font-normal">
        →
      </span>
    </Link>
  );
}
