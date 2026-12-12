import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { tailEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 40);
  const rows = await tailEvents(Math.min(200, limit));
  return NextResponse.json({
    events: rows.map((e) => ({
      id: e.id,
      type: e.type,
      level: e.level,
      source: e.source,
      payload: e.payload,
      createdAt: e.createdAt.toISOString(),
    })),
  });
}
