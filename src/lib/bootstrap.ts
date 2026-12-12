import { seedIfEmpty } from "@/lib/seed";

let pending: Promise<{ seeded: boolean }> | null = null;

/** Runs the idempotent bootstrap at most once per process. */
export function ensureSeeded(): Promise<{ seeded: boolean }> {
  if (!pending) {
    pending = seedIfEmpty().catch((err) => {
      console.error("[bootstrap] seed failed", err);
      pending = null;
      return { seeded: false };
    });
  }
  return pending;
}
