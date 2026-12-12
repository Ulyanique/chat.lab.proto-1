import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const rows = await db.select().from(settings).orderBy(asc(settings.key));
  return NextResponse.json({
    settings: rows.map((r) => ({ key: r.key, value: r.value })),
  });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const key = String(body.key ?? "");
  if (!key) return NextResponse.json({ error: "key required" }, { status: 400 });

  const [row] = await db
    .insert(settings)
    .values({ key, value: body.value })
    .onConflictDoUpdate({ target: settings.key, set: { value: body.value } })
    .returning();

  return NextResponse.json({ setting: row });
}
