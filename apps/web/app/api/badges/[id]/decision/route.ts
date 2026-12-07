import { NextResponse } from "next/server";
import { z } from "zod";
import { db, badges, users } from "@esa/db";
import { eq } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import { sendBadgeDecisionEmail } from "@/lib/email";
import { notifyUser } from "@/lib/push";
import { generateUniqueBadgeNumber, isUniqueViolation } from "@/lib/badgeNumber";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().max(500).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const badgeId = Number(id);
  if (!Number.isInteger(badgeId) || badgeId <= 0) {
    return NextResponse.json({ error: "Invalid badge ID" }, { status: 400 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const [row] = await db
    .select({
      id: badges.id,
      userId: badges.userId,
      status: badges.status,
      userEmail: users.email,
    })
    .from(badges)
    .innerJoin(users, eq(badges.userId, users.id))
    .where(eq(badges.id, badgeId))
    .limit(1);

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.status !== "pending_verification") {
    return NextResponse.json({ error: "This application was already decided." }, { status: 409 });
  }

  if (parsed.data.decision === "approve") {
    // Retry transparently if two concurrent approvals draw the same random number
    let assignedNumber: string | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = await generateUniqueBadgeNumber();
      try {
        await db
          .update(badges)
          .set({
            status: "active",
            badgeNumber: candidate,
            approvedBy: admin.id,
            approvedAt: new Date(),
            adminNote: parsed.data.note ?? null,
          })
          .where(eq(badges.id, badgeId));
        assignedNumber = candidate;
        break;
      } catch (err) {
        if (!isUniqueViolation(err) || attempt === 4) throw err;
      }
    }

    if (!assignedNumber) {
      return NextResponse.json({ error: "Could not allocate a unique badge number. Please retry." }, { status: 500 });
    }

    await notifyUser({
      userId: row.userId,
      type: "badge_decision",
      title: "Your ESA Badge is active",
      body: `Badge No. ${assignedNumber} — thank you for supporting ESA.`,
      link: "/profile",
    });
    try {
      await sendBadgeDecisionEmail(row.userEmail, "active", parsed.data.note, assignedNumber);
    } catch (err) {
      console.error("Badge approval email failed:", err);
    }

    return NextResponse.json({ ok: true, badgeNumber: assignedNumber });
  } else {
    await db
      .update(badges)
      .set({
        status: "rejected",
        approvedBy: admin.id,
        approvedAt: new Date(),
        adminNote: parsed.data.note ?? null,
      })
      .where(eq(badges.id, badgeId));

    await notifyUser({
      userId: row.userId,
      type: "badge_decision",
      title: "Your ESA Badge application needs another look",
      body: parsed.data.note || "Please check your payment code and resubmit.",
      link: "/profile",
    });
    try {
      await sendBadgeDecisionEmail(row.userEmail, "rejected", parsed.data.note);
    } catch (err) {
      console.error("Badge rejection email failed:", err);
    }

    return NextResponse.json({ ok: true });
  }
}
