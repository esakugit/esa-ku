import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users, badges, clubAdmins } from "@esa/db";
import { eq, desc, and, ne, sql } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import {
  generateUniqueBadgeNumber,
  isBadgeNumberTaken,
  isUniqueViolation,
} from "@/lib/badgeNumber";
import { notifyUser } from "@/lib/push";
import { sendBadgeDecisionEmail } from "@/lib/email";

function currentAcademicYear(): string {
  const now = new Date();
  const y = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}/${y + 1}`;
}

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify_email"),
  }),
  z.object({
    action: z.literal("assign_badge"),
    badgeNumber: z.string().trim().max(20).optional(),
    status: z.enum(["active", "pending_verification", "expired", "rejected"]).default("active"),
  }),
  z.object({
    action: z.literal("update_role"),
    role: z.enum(["student", "class_rep", "club_admin", "esa_admin"]),
    cohortId: z.number().int().positive().optional(),
    clubId: z.number().int().positive().optional(),
  }),
  z.object({
    action: z.literal("update_profile"),
    fullName: z.string().trim().min(2).max(160).optional(),
    regNo: z.string().trim().max(30).nullable().optional(),
    departmentId: z.number().int().positive().nullable().optional(),
    cohortId: z.number().int().positive().nullable().optional(),
  }),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  const target = await db.query.users.findFirst({
    where: eq(users.id, userId),
  });

  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const targetBadges = await db
    .select()
    .from(badges)
    .where(eq(badges.userId, userId))
    .orderBy(desc(badges.createdAt));

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.issues }, { status: 400 });
  }

  const { action } = parsed.data;

  // 1. Manually verify member's email
  if (action === "verify_email") {
    await db
      .update(users)
      .set({ emailVerifiedAt: new Date(), verificationToken: null, verificationTokenExpiresAt: null, updatedAt: new Date() })
      .where(eq(users.id, userId));
    return NextResponse.json({ ok: true, message: "Member email verified successfully" });
  }

  // 2. Assign / Activate / Update Membership Badge
  if (action === "assign_badge") {
    const customBadgeNumber = parsed.data.badgeNumber?.trim().toUpperCase() || undefined;
    const latestBadge = targetBadges[0];
    const wasAlreadyActive = latestBadge?.status === "active";

    if (customBadgeNumber) {
      if (!/^ESA-\d{3,6}$/i.test(customBadgeNumber)) {
        return NextResponse.json(
          { error: "Badge number must follow the format ESA-1234 (e.g. ESA-4821)." },
          { status: 400 },
        );
      }
      const taken = await isBadgeNumberTaken(customBadgeNumber, {
        excludeBadgeId: latestBadge?.id,
      });
      if (taken) {
        return NextResponse.json(
          { error: `${customBadgeNumber} is already assigned to another member or on the legacy roster.` },
          { status: 409 },
        );
      }
    }

    let finalBadgeNumber: string | null = null;
    for (let attempt = 0; attempt < (customBadgeNumber ? 1 : 5); attempt++) {
      // If editing status on an existing badge with a number and no new custom number was given,
      // preserve existing number only if status is NOT active; if activating with blank input, generate fresh random 4-digit.
      const candidate =
        customBadgeNumber ??
        (parsed.data.status !== "active" && latestBadge?.badgeNumber
          ? latestBadge.badgeNumber
          : await generateUniqueBadgeNumber());

      try {
        if (latestBadge) {
          await db
            .update(badges)
            .set({
              badgeNumber: candidate,
              status: parsed.data.status,
              approvedBy: admin.id,
              approvedAt: new Date(),
            })
            .where(eq(badges.id, latestBadge.id));
        } else {
          await db.insert(badges).values({
            userId,
            badgeNumber: candidate,
            status: parsed.data.status,
            paymentReference: "ADMIN-ACTIVATED",
            academicYear: currentAcademicYear(),
            approvedBy: admin.id,
            approvedAt: new Date(),
          });
        }
        finalBadgeNumber = candidate;
        break;
      } catch (err) {
        if (customBadgeNumber || !isUniqueViolation(err) || attempt === 4) {
          if (isUniqueViolation(err)) {
            return NextResponse.json(
              { error: `${candidate} is already assigned to another member.` },
              { status: 409 },
            );
          }
          throw err;
        }
      }
    }

    if (!finalBadgeNumber) {
      return NextResponse.json({ error: "Could not allocate a unique badge number. Please retry." }, { status: 500 });
    }

    if (parsed.data.status === "active") {
      await notifyUser({
        userId,
        type: "badge_decision",
        title: wasAlreadyActive ? "Your ESA Membership Badge was updated" : "Your ESA Membership Badge is active",
        body: `Badge No. ${finalBadgeNumber} — your official ESA card is active.`,
        link: "/profile",
      });
      if (!wasAlreadyActive) {
        try {
          await sendBadgeDecisionEmail(target.email, "active", null, finalBadgeNumber);
        } catch (err) {
          console.error("Admin badge activation email failed:", err);
        }
      }
    }

    return NextResponse.json({ ok: true, badgeNumber: finalBadgeNumber, status: parsed.data.status });
  }

  // 3. Update Role
  if (action === "update_role") {
    if (target.role === "super_admin") {
      return NextResponse.json({ error: "Cannot modify a Super Admin's role." }, { status: 400 });
    }

    if (parsed.data.role === "class_rep") {
      const cohortId = parsed.data.cohortId ?? target.cohortId;
      if (!cohortId) {
        return NextResponse.json(
          { error: "Student must have a cohort before being assigned class rep." },
          { status: 400 },
        );
      }
      await db.update(users).set({ role: "class_rep", cohortId, updatedAt: new Date() }).where(eq(users.id, userId));
    } else if (parsed.data.role === "club_admin") {
      await db.update(users).set({ role: "club_admin", updatedAt: new Date() }).where(eq(users.id, userId));
      if (parsed.data.clubId) {
        await db
          .insert(clubAdmins)
          .values({ userId, clubId: parsed.data.clubId, level: "owner" })
          .onConflictDoUpdate({
            target: [clubAdmins.userId, clubAdmins.clubId],
            set: { level: "owner" },
          });
      }
    } else {
      await db.update(users).set({ role: parsed.data.role, updatedAt: new Date() }).where(eq(users.id, userId));
    }

    return NextResponse.json({ ok: true, role: parsed.data.role });
  }

  // 4. Update Profile details (fullName, regNo, department, cohort)
  if (action === "update_profile") {
    const updateData: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.fullName !== undefined) {
      updateData.fullName = parsed.data.fullName.trim();
    }
    if (parsed.data.regNo !== undefined) {
      const normalizedReg = parsed.data.regNo ? parsed.data.regNo.trim().toUpperCase() : null;
      if (normalizedReg) {
        const regConflict = await db
          .select({ id: users.id })
          .from(users)
          .where(and(sql`lower(${users.regNo}) = ${normalizedReg.toLowerCase()}`, ne(users.id, userId)))
          .limit(1);
        if (regConflict.length > 0) {
          return NextResponse.json(
            { error: "That registration number is already linked to another member." },
            { status: 409 },
          );
        }
      }
      updateData.regNo = normalizedReg;
    }
    if (parsed.data.departmentId !== undefined) updateData.departmentId = parsed.data.departmentId;
    if (parsed.data.cohortId !== undefined) updateData.cohortId = parsed.data.cohortId;

    await db.update(users).set(updateData).where(eq(users.id, userId));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
