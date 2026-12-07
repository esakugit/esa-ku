import { NextResponse } from "next/server";
import { z } from "zod";
import { db, resources } from "@esa/db";
import { eq } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";

const patchSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  type: z.enum(["past_paper", "notes", "slides", "other"]).optional(),
  departmentId: z.number().int().positive().optional(),
  courseId: z.number().int().positive().nullable().optional(),
  academicYear: z.string().trim().max(9).nullable().optional(),
  examType: z.enum(["cat_1", "cat_2", "main_exam", "assignment"]).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const resourceId = Number(id);
  if (!Number.isInteger(resourceId) || resourceId <= 0) {
    return NextResponse.json({ error: "Invalid resource ID" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  }

  const [updated] = await db
    .update(resources)
    .set({
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
      ...(parsed.data.departmentId !== undefined ? { departmentId: parsed.data.departmentId } : {}),
      ...(parsed.data.courseId !== undefined ? { courseId: parsed.data.courseId } : {}),
      ...(parsed.data.academicYear !== undefined ? { academicYear: parsed.data.academicYear || null } : {}),
      ...(parsed.data.examType !== undefined ? { examType: parsed.data.examType } : {}),
    })
    .where(eq(resources.id, resourceId))
    .returning();

  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(updated);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  const resourceId = Number(id);
  if (!Number.isInteger(resourceId) || resourceId <= 0) {
    return NextResponse.json({ error: "Invalid resource ID" }, { status: 400 });
  }

  await db.delete(resources).where(eq(resources.id, resourceId));
  return NextResponse.json({ ok: true });
}
