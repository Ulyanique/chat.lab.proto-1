import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { plugins, tools } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const [toolRows, pluginRows] = await Promise.all([
    db.select().from(tools),
    db.select().from(plugins),
  ]);

  return NextResponse.json({
    tools: toolRows.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      permission: t.permission,
      enabled: t.enabled,
      calls: t.calls,
      inputSchema: t.inputSchema,
    })),
    plugins: pluginRows.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      version: p.version,
      description: p.description,
      permissions: p.permissions ?? [],
      entrypoint: p.entrypoint,
      status: p.status,
    })),
  });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const [row] = await db.select().from(tools).where(eq(tools.id, id)).limit(1);
  if (!row) return NextResponse.json({ error: "tool not found" }, { status: 404 });

  const [updated] = await db
    .update(tools)
    .set({ enabled: typeof body.enabled === "boolean" ? body.enabled : !row.enabled })
    .where(eq(tools.id, id))
    .returning();

  return NextResponse.json({ tool: updated });
}
