import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";
import { recall } from "@/lib/generate";
import { estimateTokens } from "@/lib/embed";
import { providerFor, resolveModel } from "@/lib/providers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const encoder = new TextEncoder();

function sse(payload: Record<string, unknown>) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export async function POST(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const isRegenerate = content === "";

  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);
  if (!conv) return NextResponse404();

  /* ── prepare the turn ─────────────────────────────────────────── */
  let prompt = content;

  if (isRegenerate) {
    const history = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.createdAt));
    const lastUser = [...history].reverse().find((m) => m.role === "user");
    if (!lastUser) return NextResponse400("no user message to regenerate from");
    prompt = lastUser.content;
    const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
    if (lastAssistant) {
      await db.delete(messages).where(eq(messages.id, lastAssistant.id));
    }
  } else {
    await db.insert(messages).values({
      conversationId: id,
      role: "user",
      content: prompt,
      tokensIn: estimateTokens(prompt),
      status: "complete",
    });
    await emit(
      "chat.message.received",
      { conversationId: id, chars: prompt.length },
      { source: "chat-service" },
    );
  }

  /* ── Context Manager: bounded history + memory + RAG ──────────── */
  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(desc(messages.createdAt))
    .limit(12);

  const context = [...history].reverse().map((m) => ({
    role: m.role as "system" | "user" | "assistant",
    content: m.content,
  }));

  const { memory, sources } = await recall(prompt, 5, 4);
  const modelId = (await resolveModel("chat")) ?? undefined;
  const provider = providerFor("ollama", "http://127.0.0.1:11434");
  await provider.initialize();

  const startedAt = Date.now();

  /* ── stream ───────────────────────────────────────────────────── */
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      let tokensOut = 0;
      let stopped = false;

      const onAbort = () => {
        stopped = true;
      };
      req.signal.addEventListener("abort", onAbort);

      try {
        for await (const chunk of provider.generate({
          modelId: modelId ?? "",
          messages: context,
          signal: req.signal,
        })) {
          if (chunk.delta) {
            text += chunk.delta;
            controller.enqueue(encoder.encode(sse({ delta: chunk.delta })));
          }
          if (chunk.done && chunk.tokens) tokensOut = chunk.tokens;
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            sse({ error: err instanceof Error ? err.message : "generation failed" }),
          ),
        );
      } finally {
        req.signal.removeEventListener("abort", onAbort);
      }

      const latencyMs = Date.now() - startedAt;
      const outTokens = tokensOut || estimateTokens(text);

      const [saved] = await db
        .insert(messages)
        .values({
          conversationId: id,
          role: "assistant",
          content: text,
          modelId: modelId ?? null,
          tokensIn: estimateTokens(prompt),
          tokensOut: outTokens,
          latencyMs,
          status: stopped || req.signal.aborted ? "stopped" : "complete",
          sources: sources.map((s) => ({ doc: s.doc, chunk: s.chunk, score: s.score })),
          memoryIds: memory.map((m) => m.id),
        })
        .returning();

      await db
        .update(conversations)
        .set({
          updatedAt: new Date(),
          messageCount: (await countMessages(id)) ,
          ...(conv.modelId ? {} : { modelId: modelId ?? null }),
        })
        .where(eq(conversations.id, id));

      await emit(
        "chat.response.generated",
        { conversationId: id, tokens: outTokens, latencyMs, rag: sources.length },
        { source: "chat-service" },
      );

      controller.enqueue(
        encoder.encode(
          sse({
            done: true,
            messageId: saved.id,
            tokens: outTokens,
            latencyMs,
            stopped,
            sources: sources.map((s) => ({ doc: s.doc, chunk: s.chunk, score: s.score })),
            memory: memory.map((m) => ({ id: m.id, type: m.type, content: m.content })),
          }),
        ),
      );
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

async function countMessages(conversationId: string) {
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, conversationId));
  return rows.length;
}

function NextResponse404() {
  return new Response(JSON.stringify({ error: "not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

function NextResponse400(msg: string) {
  return new Response(JSON.stringify({ error: msg }), {
    status: 400,
    headers: { "Content-Type": "application/json" },
  });
}
