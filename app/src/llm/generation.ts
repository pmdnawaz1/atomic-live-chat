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
