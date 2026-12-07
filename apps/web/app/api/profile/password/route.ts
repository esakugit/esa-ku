import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users } from "@esa/db";
import { eq } from "drizzle-orm";
import { requireApiUser, isResponse } from "@/lib/api";
import { verifyPassword, hashPassword } from "@/lib/password";

const schema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: z.string().min(8, "New password must be at least 8 characters."),
});

export async function POST(req: Request) {
  const sessionUser = await requireApiUser();
  if (isResponse(sessionUser)) return sessionUser;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const user = await db.query.users.findFirst({ where: eq(users.id, sessionUser.id) });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ error: "Your current password is incorrect." }, { status: 400 });
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, user.id));

  return NextResponse.json({ ok: true, message: "Password updated successfully." });
}
