import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { models } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";
import { providerFor } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const action = body.action === "unload" ? "unload" : "load";

  const [row] = await db.select().from(models).where(eq(models.id, id)).limit(1);
  if (!row) return NextResponse.json({ error: "model not found" }, { status: 404 });

  const provider = providerFor("ollama", "http://127.0.0.1:11434");
  await provider.initialize();

  if (action === "unload") {
    await provider.unloadModel(id);
    await emit(
      "model.unloaded",
      { model: row.name, freedVramMb: row.vramMb },
      { source: "model-worker" },
    );
  } else {
    await provider.loadModel(id);
    await emit(
      "model.loaded",
      { model: row.name, vramMb: row.vramMb },
      { source: "model-worker" },
    );
  }

  const [updated] = await db.select().from(models).where(eq(models.id, id)).limit(1);
  return NextResponse.json({ model: updated });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const patch: Partial<typeof models.$inferInsert> = {};
  if (typeof body.temperature === "number") patch.temperature = body.temperature;
  if (typeof body.topP === "number") patch.topP = body.topP;
  if (typeof body.maxTokens === "number") patch.maxTokens = body.maxTokens;

  const [updated] = await db
    .update(models)
    .set(patch)
    .where(eq(models.id, id))
    .returning();
  if (!updated) return NextResponse.json({ error: "model not found" }, { status: 404 });
  return NextResponse.json({ model: updated });
}
