import { NextResponse } from "next/server";
import { z } from "zod";
import { db, legacyMembers } from "@esa/db";
import { eq } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import { isBadgeNumberTaken } from "@/lib/badgeNumber";

const patchSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  badgeNumber: z
    .string()
    .trim()
    .regex(/^ESA-\d{3,6}$/i, "Use the format ESA-1234")
    .transform((s) => s.toUpperCase())
    .optional(),
  regNo: z.string().trim().max(30).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

/** Edit a roster entry's details (name, badge number if unlinked, reg no, notes). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const rowId = Number(id);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const existing = await db.query.legacyMembers.findFirst({ where: eq(legacyMembers.id, rowId) });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  if (parsed.data.badgeNumber && parsed.data.badgeNumber !== existing.badgeNumber) {
    if (existing.matchedUserId) {
      return NextResponse.json(
        { error: "Cannot change badge number on an already-linked roster entry. Edit it from the Members tab instead." },
        { status: 409 },
      );
    }
    const taken = await isBadgeNumberTaken(parsed.data.badgeNumber, { excludeLegacyId: rowId });
    if (taken) {
      return NextResponse.json(
        { error: `${parsed.data.badgeNumber} is already assigned to another member or roster entry.` },
        { status: 409 },
      );
    }
  }

  const [updated] = await db
    .update(legacyMembers)
    .set({
      ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
      ...(parsed.data.badgeNumber !== undefined ? { badgeNumber: parsed.data.badgeNumber } : {}),
      ...(parsed.data.regNo !== undefined
        ? { regNo: parsed.data.regNo ? parsed.data.regNo.toUpperCase() : null }
        : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
    })
    .where(eq(legacyMembers.id, rowId))
    .returning();

  return NextResponse.json(updated);
}

/** Remove a roster entry added by mistake (e.g. a mis-typed card). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const rowId = Number(id);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const row = await db.query.legacyMembers.findFirst({ where: eq(legacyMembers.id, rowId) });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.matchedUserId) {
    return NextResponse.json(
      { error: "This entry is already linked to an account — can't delete it." },
      { status: 409 },
    );
  }

  await db.delete(legacyMembers).where(eq(legacyMembers.id, rowId));
  return NextResponse.json({ ok: true });
}
