import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users, passwordResetRequests } from "@esa/db";
import { eq, and, gt } from "drizzle-orm";
import { hashPassword } from "@/lib/password";

const resetSchema = z.object({
  token: z.string().trim().min(10),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

/** Validate whether a reset token is still active (used by /reset-password page). */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json({ valid: false, error: "Missing reset token." }, { status: 400 });
  }

  const [row] = await db
    .select({
      id: passwordResetRequests.id,
      expiresAt: passwordResetRequests.expiresAt,
      status: passwordResetRequests.status,
      email: users.email,
      fullName: users.fullName,
    })
    .from(passwordResetRequests)
    .innerJoin(users, eq(passwordResetRequests.userId, users.id))
    .where(
      and(
        eq(passwordResetRequests.token, token),
        eq(passwordResetRequests.status, "pending"),
        gt(passwordResetRequests.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { valid: false, error: "This password reset link is invalid or has expired." },
      { status: 400 },
    );
  }

  return NextResponse.json({
    valid: true,
    fullName: row.fullName,
    email: row.email,
    expiresAt: row.expiresAt,
  });
}

export async function POST(req: Request) {
  const parsed = resetSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { token, password } = parsed.data;
  const now = new Date();

  const [requestRow] = await db
    .select({
      id: passwordResetRequests.id,
      userId: passwordResetRequests.userId,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(passwordResetRequests)
    .innerJoin(users, eq(passwordResetRequests.userId, users.id))
    .where(
      and(
        eq(passwordResetRequests.token, token),
        eq(passwordResetRequests.status, "pending"),
        gt(passwordResetRequests.expiresAt, now),
      ),
    )
    .limit(1);

  if (!requestRow) {
    return NextResponse.json(
      { error: "This password reset link is invalid or has expired. Please request a new one." },
      { status: 400 },
    );
  }

  const passwordHash = await hashPassword(password);

  // Update password (and mark email verified if they weren't yet, so they aren't locked out after reset)
  await db
    .update(users)
    .set({
      passwordHash,
      emailVerifiedAt: requestRow.emailVerifiedAt ?? now,
      verificationToken: null,
      verificationTokenExpiresAt: null,
      updatedAt: now,
    })
    .where(eq(users.id, requestRow.userId));

  // Mark this request used & cancel any other pending requests for this user
  await db
    .update(passwordResetRequests)
    .set({ status: "used", usedAt: now })
    .where(eq(passwordResetRequests.id, requestRow.id));

  await db
    .update(passwordResetRequests)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(passwordResetRequests.userId, requestRow.userId),
        eq(passwordResetRequests.status, "pending"),
      ),
    );

  return NextResponse.json({
    ok: true,
    message: "Your password has been updated. You can now log in with your new password.",
  });
}
