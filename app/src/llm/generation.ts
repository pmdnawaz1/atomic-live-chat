/**
 * Sampling settings for chat replies, shared by the app and the eval harness
 * (app/scripts/eval) so what we measure is what ships.
 *
 * ExecuTorch's runner defaults to temperature 0.8 / top-p 0.9 — fine for big
 * models, far too random for a 1–4B model summarizing search results: it
 * drifts, narrates its sources and ignores formatting rules. Liquid's own
 * guidance for LFM2.5 is ~0.1–0.3.
 */
export const CHAT_TEMPERATURE = 0.3;

/** Upper bound on a single reply, so a rambling small model can't run on. */
export const CHAT_MAX_NEW_TOKENS = 700;

/**
 * Context-window budgeting, shared by the engine (sharedEngine) and the
 * session seeder (seed.ts) so both sides agree on what fits in KV cache.
 * A single source of truth: when these drifted, seeds could still overflow.
 */
/** Tokens kept free for the reply itself. */
export const REPLY_RESERVE_TOKENS = 700;
/** Rough chars-per-token for budgeting (English prose / markdown). */
export const CHARS_PER_TOKEN = 3.5;
