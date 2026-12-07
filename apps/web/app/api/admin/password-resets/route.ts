import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users, passwordResetRequests } from "@esa/db";
import { eq, and, desc } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import { generateToken, tokenExpiry } from "@/lib/tokens";
import { sendPasswordResetEmail } from "@/lib/email";

/**
 * ESA Admin endpoint to monitor all password reset requests (especially failed emails),
 * copy recovery links to assist locked-out students, or generate a fresh reset link.
 */
export async function GET() {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const rows = await db
    .select({
      id: passwordResetRequests.id,
      userId: passwordResetRequests.userId,
      token: passwordResetRequests.token,
      status: passwordResetRequests.status,
      emailDelivered: passwordResetRequests.emailDelivered,
      emailError: passwordResetRequests.emailError,
      expiresAt: passwordResetRequests.expiresAt,
      usedAt: passwordResetRequests.usedAt,
      createdAt: passwordResetRequests.createdAt,
      user: {
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        regNo: users.regNo,
      },
    })
    .from(passwordResetRequests)
    .innerJoin(users, eq(passwordResetRequests.userId, users.id))
    .orderBy(desc(passwordResetRequests.createdAt))
    .limit(50);

  const now = Date.now();
  const enriched = rows.map((r) => ({
    ...r,
    isExpired: r.status === "pending" && new Date(r.expiresAt).getTime() <= now,
    resetPath: `/reset-password?token=${encodeURIComponent(r.token)}`,
  }));

  return NextResponse.json(enriched);
}

const createSchema = z.object({
  userId: z.number().int().positive(),
  sendEmail: z.boolean().default(true),
});

/** Admin-initiated password reset link generation (with optional email dispatch). */
export async function POST(req: Request) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const target = await db.query.users.findFirst({ where: eq(users.id, parsed.data.userId) });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  await db
    .update(passwordResetRequests)
    .set({ status: "cancelled" })
    .where(and(eq(passwordResetRequests.userId, target.id), eq(passwordResetRequests.status, "pending")));

  const token = generateToken();
  const expiresAt = tokenExpiry(2);

  let emailDelivered = false;
  let emailError: string | null = null;
  if (parsed.data.sendEmail) {
    try {
      await sendPasswordResetEmail(target.email, target.fullName, token);
      emailDelivered = true;
    } catch (err: unknown) {
      emailDelivered = false;
      emailError = err instanceof Error ? err.message : String(err);
    }
  }

  const [created] = await db
    .insert(passwordResetRequests)
    .values({
      userId: target.id,
      token,
      status: "pending",
      emailDelivered,
      emailError,
      expiresAt,
    })
    .returning();

  return NextResponse.json(
    {
      ...created,
      resetPath: `/reset-password?token=${encodeURIComponent(token)}`,
      user: { id: target.id, fullName: target.fullName, email: target.email },
    },
    { status: 201 },
  );
}

/** Cancel/dismiss a pending password reset request. */
export async function DELETE(req: Request) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Valid id required" }, { status: 400 });
  }

  await db
    .update(passwordResetRequests)
    .set({ status: "cancelled" })
    .where(eq(passwordResetRequests.id, id));

  return NextResponse.json({ ok: true });
}
