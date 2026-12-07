import Image from "next/image";
import Link from "next/link";
import { db, badges, users, departments, legacyMembers } from "@esa/db";
import { eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function VerifyBadgeResultPage({
  params,
}: {
  params: Promise<{ badgeNumber: string }>;
}) {
  const { badgeNumber: rawParam } = await params;
  const decoded = decodeURIComponent(rawParam).trim().toUpperCase();
  const normalized = decoded.startsWith("ESA-") ? decoded : `ESA-${decoded}`;

  const [badgeRow] = await db
    .select({
      badgeNumber: badges.badgeNumber,
      status: badges.status,
      academicYear: badges.academicYear,
      approvedAt: badges.approvedAt,
      fullName: users.fullName,
      regNo: users.regNo,
      role: users.role,
      departmentName: departments.name,
      departmentCode: departments.code,
    })
    .from(badges)
    .innerJoin(users, eq(badges.userId, users.id))
    .leftJoin(departments, eq(users.departmentId, departments.id))
    .where(sql`upper(${badges.badgeNumber}) = ${normalized}`)
    .limit(1);

  const legacyRow = !badgeRow
    ? await db.query.legacyMembers.findFirst({
        where: sql`upper(${legacyMembers.badgeNumber}) = ${normalized}`,
      })
    : null;

  const isActive = badgeRow?.status === "active";
  const isLegacyUnlinked = !badgeRow && Boolean(legacyRow);

  return (
    <main className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-block">
            <Image src="/brand/logo.png" alt="ESA-KU" width={68} height={40} className="mx-auto" />
          </Link>
          <p className="text-[11px] font-bold uppercase tracking-widest text-accent">
            ESA Kenyatta University · Official Verification
          </p>
        </div>

        <div className="card overflow-hidden">
          {/* Status Banner */}
          <div
            className={`px-6 py-5 text-center border-b ${
              isActive
                ? "bg-emerald-50 border-emerald-200"
                : isLegacyUnlinked
                ? "bg-blue-50 border-blue-200"
                : badgeRow
                ? "bg-amber-50 border-amber-200"
                : "bg-red-50 border-red-200"
            }`}
          >
            <div
              className={`mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-full text-xl font-black ${
                isActive
                  ? "bg-emerald-600 text-white"
                  : isLegacyUnlinked
                  ? "bg-blue-600 text-white"
                  : badgeRow
                  ? "bg-amber-500 text-white"
                  : "bg-red-600 text-white"
              }`}
            >
              {isActive || isLegacyUnlinked ? "✓" : "!"}
            </div>

            <h1 className="text-lg font-extrabold text-ink">
              {isActive
                ? "Verified Active Member"
                : isLegacyUnlinked
                ? "Verified Legacy Card Holder"
                : badgeRow
                ? `Badge ${badgeRow.status.replace("_", " ").toUpperCase()}`
                : "Badge Not Found"}
            </h1>
            <p className="mt-1 font-mono text-sm font-black tracking-widest text-neutral-700">
              {badgeRow?.badgeNumber ?? legacyRow?.badgeNumber ?? normalized}
            </p>
          </div>

          {/* Details */}
          <div className="p-6 space-y-3 text-sm">
            {badgeRow ? (
              <>
                <Row label="Member Name" value={badgeRow.fullName} bold />
                {badgeRow.departmentName && (
                  <Row
                    label="Department"
                    value={`${badgeRow.departmentName}${badgeRow.departmentCode ? ` (${badgeRow.departmentCode})` : ""}`}
                  />
                )}
                {badgeRow.regNo && <Row label="Reg. Number" value={badgeRow.regNo} mono />}
                <Row label="Academic Year" value={badgeRow.academicYear || "Current"} />
                <Row
                  label="Membership Status"
                  value={isActive ? "Active & Verified" : badgeRow.status.replace("_", " ")}
                  accent={isActive ? "good" : "bad"}
                />
                {badgeRow.approvedAt && (
                  <Row
                    label="Verified On"
                    value={new Date(badgeRow.approvedAt).toLocaleDateString("en-KE", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  />
                )}
              </>
            ) : legacyRow ? (
              <>
                <Row label="Member Name" value={legacyRow.fullName} bold />
                {legacyRow.regNo && <Row label="Reg. Number" value={legacyRow.regNo} mono />}
                <Row label="Record Type" value="Pre-Platform Physical Card Roster" />
                <Row label="Membership Status" value="Valid Historical Member" accent="good" />
              </>
            ) : (
              <p className="text-center text-xs text-neutral-600 leading-relaxed py-2">
                No active or historical ESA Kenyatta University membership record matches{" "}
                <strong className="font-mono text-ink">{normalized}</strong>. Please double-check the number on the card or contact ESA Executive support.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 text-xs">
          <Link href="/verify" className="font-semibold text-accent hover:underline">
            Verify another badge
          </Link>
          <span className="text-neutral-300">·</span>
          <Link href="/" className="font-semibold text-neutral-500 hover:text-ink hover:underline">
            ESA Platform Home
          </Link>
        </div>
      </div>
    </main>
  );
}

function Row({
  label,
  value,
  bold,
  mono,
  accent,
}: {
  label: string;
  value: string;
  bold?: boolean;
  mono?: boolean;
  accent?: "good" | "bad";
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-neutral-100 pb-2.5 last:border-b-0 last:pb-0">
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <span
        className={`text-right text-xs ${
          bold ? "font-bold text-ink text-sm" : "font-semibold text-ink"
        } ${mono ? "font-mono" : ""} ${
          accent === "good" ? "!text-emerald-700" : accent === "bad" ? "!text-red-600" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}
