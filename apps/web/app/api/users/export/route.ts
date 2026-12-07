import { NextResponse } from "next/server";
import { db, users, badges, departments, cohorts } from "@esa/db";
import { eq, desc } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";

function csvCell(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Treasury & Elections CSV export of members + active badges + M-Pesa references.
 * Supports the same ?q=, ?role=, and ?status= filters as GET /api/users.
 */
export async function GET(req: Request) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const roleFilter = searchParams.get("role") || "all";
  const statusFilter = searchParams.get("status") || "all";

  const allUsers = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      regNo: users.regNo,
      role: users.role,
      emailVerifiedAt: users.emailVerifiedAt,
      createdAt: users.createdAt,
      departmentName: departments.name,
      departmentCode: departments.code,
      cohortLabel: cohorts.label,
    })
    .from(users)
    .leftJoin(departments, eq(users.departmentId, departments.id))
    .leftJoin(cohorts, eq(users.cohortId, cohorts.id))
    .orderBy(desc(users.createdAt));

  const allBadges = await db.select().from(badges).orderBy(desc(badges.createdAt));
  const badgesByUser = new Map<number, typeof allBadges>();
  for (const b of allBadges) {
    if (!badgesByUser.has(b.userId)) badgesByUser.set(b.userId, []);
    badgesByUser.get(b.userId)!.push(b);
  }

  let rows = allUsers.map((u) => ({
    ...u,
    badges: badgesByUser.get(u.id) ?? [],
  }));

  if (q) {
    rows = rows.filter((u) => {
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.regNo?.toLowerCase().includes(q) ?? false) ||
        u.badges.some((b) => b.badgeNumber?.toLowerCase().includes(q))
      );
    });
  }

  if (roleFilter !== "all") {
    rows = rows.filter((u) => u.role === roleFilter);
  }

  if (statusFilter === "active") {
    rows = rows.filter((u) => u.badges.some((b) => b.status === "active"));
  } else if (statusFilter === "pending") {
    rows = rows.filter((u) => u.badges.some((b) => b.status === "pending_verification"));
  } else if (statusFilter === "unregistered") {
    rows = rows.filter((u) => u.badges.length === 0);
  }

  const header = [
    "Member ID",
    "Full Name",
    "Email",
    "Reg Number",
    "Department",
    "Cohort",
    "Role",
    "Email Verified",
    "Badge Number",
    "Badge Status",
    "M-Pesa Reference",
    "Academic Year",
    "Approved Date",
    "Joined Date",
  ];

  const lines = [header.map(csvCell).join(",")];
  for (const u of rows) {
    const b = u.badges.find((x) => x.status === "active") ?? u.badges[0] ?? null;
    lines.push(
      [
        u.id,
        u.fullName,
        u.email,
        u.regNo ?? "",
        u.departmentName ? `${u.departmentName} (${u.departmentCode})` : "",
        u.cohortLabel ?? "",
        u.role,
        u.emailVerifiedAt ? "Yes" : "No",
        b?.badgeNumber ?? "",
        b?.status ?? "none",
        b?.paymentReference ?? "",
        b?.academicYear ?? "",
        b?.approvedAt ? new Date(b.approvedAt).toISOString().slice(0, 10) : "",
        new Date(u.createdAt).toISOString().slice(0, 10),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  const csvBody = "\uFEFF" + lines.join("\r\n"); // UTF-8 BOM for clean Excel import
  const today = new Date().toISOString().slice(0, 10);

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ESA-Members-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
