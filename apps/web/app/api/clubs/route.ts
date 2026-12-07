import { NextResponse } from "next/server";
import { z } from "zod";
import { db, clubs, clubAdmins, users } from "@esa/db";
import { eq } from "drizzle-orm";
import { requireApiEsaAdmin, isResponse } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isEsaAdmin } from "@/lib/roles";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Public directory — every club shows here regardless of Badge status (spec §06). */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const includeAdmins = searchParams.get("includeAdmins") === "true";

  const rows = await db.query.clubs.findMany({ orderBy: (c, { asc }) => asc(c.name) });

  if (!includeAdmins) {
    return NextResponse.json(rows);
  }

  const user = await getCurrentUser();
  if (!user || !isEsaAdmin(user)) {
    return NextResponse.json(rows);
  }

  const adminRows = await db
    .select({
      clubId: clubAdmins.clubId,
      userId: clubAdmins.userId,
      level: clubAdmins.level,
      fullName: users.fullName,
      email: users.email,
    })
    .from(clubAdmins)
    .innerJoin(users, eq(clubAdmins.userId, users.id));

  const byClub = new Map<number, { userId: number; level: string; fullName: string; email: string }[]>();
  for (const a of adminRows) {
    if (!byClub.has(a.clubId)) byClub.set(a.clubId, []);
    byClub.get(a.clubId)!.push({
      userId: a.userId,
      level: a.level,
      fullName: a.fullName,
      email: a.email,
    });
  }

  return NextResponse.json(
    rows.map((c) => ({
      ...c,
      admins: byClub.get(c.id) ?? [],
    })),
  );
}

const createSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
  category: z.string().max(80).optional(),
  externalUrl: z.string().url().optional().or(z.literal("")),
  logoBlobUrl: z.string().optional(),
  isPlatformOwner: z.boolean().optional(),
});

export async function POST(req: Request) {
  const admin = await requireApiEsaAdmin();
  if (isResponse(admin)) return admin;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const baseSlug = slugify(parsed.data.name);
  let slug = baseSlug;
  let n = 1;
  while (await db.query.clubs.findFirst({ where: (c, { eq }) => eq(c.slug, slug) })) {
    slug = `${baseSlug}-${++n}`;
  }

  const [row] = await db
    .insert(clubs)
    .values({
      name: parsed.data.name,
      slug,
      description: parsed.data.description || null,
      category: parsed.data.category || null,
      externalUrl: parsed.data.externalUrl || null,
      logoBlobUrl: parsed.data.logoBlobUrl || null,
      isPlatformOwner: parsed.data.isPlatformOwner ?? false,
    })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
