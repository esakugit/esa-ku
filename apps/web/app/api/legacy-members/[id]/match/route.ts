import { NextResponse } from "next/server";
import { z } from "zod";
import { db, legacyMembers, badges, users } from "@esa/db";
import { eq, or, desc, sql } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import { notifyUser } from "@/lib/push";
import { sendBadgeDecisionEmail } from "@/lib/email";

const schema = z.object({
  // Look the account up by whichever the admin has handy — their login email
  // or the reg. no. they entered on complete-profile.
  identifier: z.string().trim().min(2).max(255),
});

function currentAcademicYear(): string {
  const now = new Date();
  const y = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}/${y + 1}`;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const rowId = Number(id);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the member's email or reg. number." }, { status: 400 });

  const roster = await db.query.legacyMembers.findFirst({ where: eq(legacyMembers.id, rowId) });
  if (!roster) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (roster.matchedUserId) {
    return NextResponse.json({ error: "This roster entry is already linked to an account." }, { status: 409 });
  }

  const identifier = parsed.data.identifier.trim();
  const lowerId = identifier.toLowerCase();
  const target = await db.query.users.findFirst({
    where: or(
      sql`lower(${users.email}) = ${lowerId}`,
      sql`lower(${users.regNo}) = ${lowerId}`,
    ),
  });
  if (!target) {
    return NextResponse.json(
      { error: "No account found with that email or reg. number — ask them to sign up first." },
      { status: 404 },
    );
  }

  const targetBadges = await db
    .select()
    .from(badges)
    .where(eq(badges.userId, target.id))
    .orderBy(desc(badges.createdAt));

  const activeBadge = targetBadges.find((b) => b.status === "active");
  if (activeBadge) {
    return NextResponse.json(
      { error: `${target.fullName} already has an active Badge (${activeBadge.badgeNumber}).` },
      { status: 409 },
    );
  }

  const latestBadge = targetBadges[0];
  try {
    if (latestBadge) {
      await db
        .update(badges)
        .set({
          status: "active",
          badgeNumber: roster.badgeNumber,
          academicYear: latestBadge.academicYear ?? currentAcademicYear(),
          approvedBy: admin.id,
          approvedAt: new Date(),
          adminNote: "Linked from the pre-platform membership roster.",
        })
        .where(eq(badges.id, latestBadge.id));
    } else {
      await db.insert(badges).values({
        userId: target.id,
        badgeNumber: roster.badgeNumber,
        status: "active",
        paymentReference: "IMPORTED-ROSTER",
        academicYear: currentAcademicYear(),
        approvedBy: admin.id,
        approvedAt: new Date(),
        adminNote: "Linked from the pre-platform membership roster.",
      });
    }
  } catch {
    return NextResponse.json(
      { error: `Badge number ${roster.badgeNumber} is already assigned to another member.` },
      { status: 409 },
    );
  }

  await db
    .update(legacyMembers)
    .set({ matchedUserId: target.id, matchedAt: new Date() })
    .where(eq(legacyMembers.id, roster.id));

  await notifyUser({
    userId: target.id,
    type: "badge_decision",
    title: "Your ESA Badge is active",
    body: `Badge No. ${roster.badgeNumber} — welcome back to the platform.`,
    link: "/profile",
  });
  try {
    await sendBadgeDecisionEmail(target.email, "active", null, roster.badgeNumber);
  } catch (err) {
    console.error("Badge link email failed:", err);
  }

  return NextResponse.json({
    ok: true,
    badgeNumber: roster.badgeNumber,
    user: { id: target.id, fullName: target.fullName },
  });
}
