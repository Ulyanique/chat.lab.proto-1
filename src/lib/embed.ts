/**
 * Embedding Engine — local, dependency-free hashed bag-of-tokens embeddings.
 * Swap-in point: replace `embed()` with an adapter call (Ollama / llama.cpp /
 * sentence-transformers) without touching any caller, since every consumer
 * only depends on `embed` + `cosine`.
 */

const DIMS = 128;

function fnv1a(token: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "are", "was", "have",
  "not", "you", "but", "can", "its", "into", "как", "что", "это", "для",
  "при", "из", "на", "по", "не", "и", "в", "с", "о", "к", "у", "же", "бы",
]);

export function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

/** Hashed token embedding, L2-normalised. Deterministic for a given string. */
export function embed(input: string, dims = DIMS): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenize(input);
  if (tokens.length === 0) return vec;

  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);

  for (const [token, count] of counts) {
    const h = fnv1a(token);
    const idx = h % dims;
    const sign = (h >>> 28 & 1) === 1 ? 1 : -1;
    // sublinear term frequency
    vec[idx] += sign * (1 + Math.log(count));
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

export function cosine(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Fallback lexical score used to blend with vector score (hybrid search). */
export function keywordScore(query: string, text: string): number {
  const q = new Set(tokenize(query));
  if (q.size === 0) return 0;
  const t = new Set(tokenize(text));
  let hits = 0;
  for (const token of q) if (t.has(token)) hits++;
  return hits / q.size;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.round(text.length / 4));
}
