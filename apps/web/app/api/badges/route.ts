import { NextResponse } from "next/server";
import { z } from "zod";
import { db, badges, users } from "@esa/db";
import { eq, and, desc } from "drizzle-orm";
import { requireApiUser, isResponse } from "@/lib/api";
import { isEsaAdmin } from "@/lib/roles";

function currentAcademicYear(): string {
  const now = new Date();
  const y = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1; // Aug–Jul cycle
  return `${y}/${y + 1}`;
}

/**
 * ESA admins see the verification queue by default; pass `?scope=mine` to
 * always fetch only the current user's own badge history (used by /profile).
 */
export async function GET(req: Request) {
  const user = await requireApiUser();
  if (isResponse(user)) return user;

  const { searchParams } = new URL(req.url);
  const scope = searchParams.get("scope");

  if (isEsaAdmin(user) && scope !== "mine") {
    const rows = await db
      .select({
        id: badges.id,
        userId: badges.userId,
        badgeNumber: badges.badgeNumber,
        status: badges.status,
        paymentReference: badges.paymentReference,
        academicYear: badges.academicYear,
        adminNote: badges.adminNote,
        createdAt: badges.createdAt,
        user: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          regNo: users.regNo,
          photoBlobUrl: users.photoBlobUrl,
          departmentId: users.departmentId,
          cohortId: users.cohortId,
          role: users.role,
        },
      })
      .from(badges)
      .innerJoin(users, eq(badges.userId, users.id))
      .where(eq(badges.status, "pending_verification"))
      .orderBy(desc(badges.createdAt));

    return NextResponse.json(rows);
  }

  const rows = await db
    .select()
    .from(badges)
    .where(eq(badges.userId, user.id))
    .orderBy(desc(badges.createdAt));

  return NextResponse.json(rows);
}

const applySchema = z.object({
  paymentReference: z.string().min(4).max(40),
});

/** Student pastes their M-Pesa confirmation code (spec §04) — an admin verifies it manually. */
export async function POST(req: Request) {
  const user = await requireApiUser();
  if (isResponse(user)) return user;

  const parsed = applySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const cleanRef = parsed.data.paymentReference.trim().toUpperCase();
  if (cleanRef.length < 8) {
    return NextResponse.json(
      { error: "Please provide a valid M-Pesa transaction reference (e.g. SAB12CD34E)." },
      { status: 400 },
    );
  }

  const existingActive = await db
    .select({ id: badges.id })
    .from(badges)
    .where(and(eq(badges.userId, user.id), eq(badges.status, "active")))
    .limit(1);
  if (existingActive.length > 0) {
    return NextResponse.json(
      { error: "Your ESA Membership Badge is already active." },
      { status: 409 },
    );
  }

  const existingPending = await db
    .select({ id: badges.id })
    .from(badges)
    .where(and(eq(badges.userId, user.id), eq(badges.status, "pending_verification")))
    .limit(1);
  if (existingPending.length > 0) {
    return NextResponse.json(
      { error: "You already have a Badge application awaiting verification." },
      { status: 409 },
    );
  }

  const duplicateRef = await db
    .select({ id: badges.id })
    .from(badges)
    .where(eq(badges.paymentReference, cleanRef))
    .limit(1);
  if (duplicateRef.length > 0) {
    return NextResponse.json(
      { error: "This M-Pesa transaction code has already been submitted." },
      { status: 409 },
    );
  }

  const [row] = await db
    .insert(badges)
    .values({
      userId: user.id,
      paymentReference: cleanRef,
      academicYear: currentAcademicYear(),
      status: "pending_verification",
    })
    .returning();

  return NextResponse.json(row, { status: 201 });
}
