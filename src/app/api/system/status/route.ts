import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { readStatus } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const status = await readStatus();
  return NextResponse.json(status);
}
