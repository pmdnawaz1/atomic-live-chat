# On-device latency: shared KV, timing traces, and speculation lite

This records the first two phases of making replies faster **entirely on the
phone**, with no server and no new model. It follows the EAGLE‑3 idea
(speculate, then verify) without copying EAGLE‑3's GPU/serving stack.

## Why not EAGLE‑3 as published

EAGLE‑3 needs intermediate target-model features, a trained draft network, and
logits for lossless verification. `react-native-executorch` exposes none of
these through `LLMRunner`, and the app's models (LFM2.5 1.2B, Gemma 4 e2b,
Phi‑4‑mini 3.8B) have no EAGLE‑3 checkpoints. See `eagle3.md` and the SOTA gap
analysis. The phone-friendly adaptation below uses text the device already has
as the draft and the KV cache as the verifier.

## Phase 1 — stop wasting time

### 1. Latency breakdown in traces

`GenerationTrace` now carries:

- `prefillMs` — KV fill before the first token (wall clock, corroborated by the
  native `LLMGenerationStats.prefillDurationMs`).
- `timeToFirstTokenMs` — turn start → first streamed token. This is the number
  users actually feel.
- `modelLoadMs` — one-time load cost, attributed to the first turn that uses a
  freshly loaded model.
- `speculation` — attempt/accept/outcome for the experimental path.

The Trace sheet (`chat/TraceSheet.tsx`) prints these via
`exportTracesFormatted()`. Use the Quality Lab on a real device to compare
before/after.

### 2. Forked KV prefix cache

`sharedEngine.ts` now prefills the invariant leading system messages **once**
per model and stores `prefixPos`. Switching threads calls `runner.reset(pos)`
to that shared prefix and prefills only that thread's tail. Previously every
thread switch re-prefilled the system prompt from zero.

`makeRoom()` (context overflow) also rebuilds from the shared prefix rather
than from zero.

### 3. Non-destructive intent classification

`runEphemeralTurn()` used to call `runner.reset(0)`, run the classifier, and
leave the conversation unmarked — forcing the next real turn to re-prefill the
entire history. It now branches the classifier off the **live KV cache**
(carrying the classification instruction inside a synthetic user turn), then
`runner.reset(savedPos)` restores the live prefix. Cold starts keep the old
standalone exchange. Result: unsure-intent turns no longer pay a full reseed.

## Phase 2 — speculation lite (experimental, dev builds)

`llm/speculation.ts` builds a short draft from an n-gram match against:

1. earlier assistant turns,
2. the grounded web passage,
3. pinned facts / durable facts.

It only fires when at least three content words match and the candidate has at
least two words. In `sendTurn()` the engine then:

1. after the user turn, prefills the chat template's assistant header plus all
   but the draft's last word in **one batched prefill**;
2. asks the target for one greedy token (`maxNewTokens: 1`);
3. accepts the draft only when that token agrees with the drafted last word
   (`draftTokenAgrees`);
4. on acceptance, prefills the last word and streams the draft prefix to the UI,
   then continues generation with an empty continuation prompt;
5. on rejection, `runner.reset(posAtEndOfUser)` and generates normally.

This verifies the **last** drafted token, not every token — so it is weaker
than full speculative sampling and is deliberately gated behind
`isDevToolsEnabled()` (debug builds). It is not lossless; treat it as a
latency experiment, not a correctness feature. Acceptance and overhead are
recorded in the trace so a real device can decide whether it earns a release.

## Verification

```sh
cd app
npm run typecheck
npm test -- --ci          # 55 suites / 538 tests
npm run lint
npx prettier --check .
```

Device checks still required:

- Compare `timeToFirstTokenMs` with speculation on/off on a low-end phone.
- Confirm thread switching prefills the system prefix once (trace + logs).
- Confirm unsure-intent turns no longer show a full-reseed stall.
- Watch for degenerate drafts (repetition, wrong language) before enabling in
  release builds.
