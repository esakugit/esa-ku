import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users, badges, passwordResetRequests } from "@esa/db";
import { eq, and, sql, inArray } from "drizzle-orm";
import { generateToken, tokenExpiry } from "@/lib/tokens";
import { sendPasswordResetEmail } from "@/lib/email";
import { notifyUser } from "@/lib/push";

const schema = z.object({
  email: z.string().trim().email().transform((s) => s.toLowerCase()),
});

/**
 * Alerts all super_admins and active-badge esa_admins via in-app + push notifications
 * whenever a password reset is requested, highlighting SMTP failures so an admin can
 * step in immediately with a one-click recovery link if the email didn't deliver.
 */
async function alertAdminsOfResetRequest(opts: {
  studentName: string;
  studentEmail: string;
  emailDelivered: boolean;
  emailError: string | null;
}) {
  const adminUsers = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(inArray(users.role, ["super_admin", "esa_admin"]));

  const activeBadges = await db
    .select({ userId: badges.userId })
    .from(badges)
    .where(eq(badges.status, "active"));
  const activeSet = new Set(activeBadges.map((b) => b.userId));

  const eligibleAdmins = adminUsers.filter(
    (a) => a.role === "super_admin" || (a.role === "esa_admin" && activeSet.has(a.id)),
  );

  const title = opts.emailDelivered
    ? `Password reset requested: ${opts.studentName}`
    : `⚠ Password reset email FAILED: ${opts.studentName}`;

  const body = opts.emailDelivered
    ? `${opts.studentEmail} requested a password reset. Email was sent — a backup recovery link is also available in Admin Console if they need help.`
    : `${opts.studentEmail} requested a password reset, but email delivery failed (${opts.emailError || "SMTP error"}). Open Admin Console to copy and share their recovery link directly.`;

  await Promise.allSettled(
    eligibleAdmins.map((admin) =>
      notifyUser({
        userId: admin.id,
        type: "password_reset_alert",
        title,
        body,
        link: "/admin",
      }),
    ),
  );
}

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const { email } = parsed.data;
  const user = await db.query.users.findFirst({
    where: sql`lower(${users.email}) = ${email}`,
  });

  // Never leak whether an account exists to unauthenticated callers
  if (!user) {
    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder — or reach out to ESA Support if it does not arrive.",
    });
  }

  // Cancel previous pending reset requests for this user so only the latest token is active
  await db
    .update(passwordResetRequests)
    .set({ status: "cancelled" })
    .where(and(eq(passwordResetRequests.userId, user.id), eq(passwordResetRequests.status, "pending")));

  const token = generateToken();
  const expiresAt = tokenExpiry(2); // 2-hour window (room for admin-assisted recovery)

  let emailDelivered = true;
  let emailError: string | null = null;
  try {
    await sendPasswordResetEmail(user.email, user.fullName, token);
  } catch (err: unknown) {
    emailDelivered = false;
    emailError = err instanceof Error ? err.message : String(err);
    console.error("[AUTH FORGOT-PASSWORD] Email delivery failed:", {
      email: user.email,
      error: emailError,
    });
  }

  await db.insert(passwordResetRequests).values({
    userId: user.id,
    token,
    status: "pending",
    emailDelivered,
    emailError,
    expiresAt,
  });

  // Always alert ESA admins (especially critical when emailDelivered === false)
  try {
    await alertAdminsOfResetRequest({
      studentName: user.fullName,
      studentEmail: user.email,
      emailDelivered,
      emailError,
    });
  } catch (err) {
    console.error("[AUTH FORGOT-PASSWORD] Failed to alert admins:", err);
  }

  return NextResponse.json({
    ok: true,
    emailDelivered,
    message: emailDelivered
      ? "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder. An ESA administrator has also been notified in case you need assistance."
      : "We recorded your password reset request, but our email service could not deliver the link automatically. An ESA administrator has been alerted on the Admin Console and can share your recovery link directly.",
  });
}
