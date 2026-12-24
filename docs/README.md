# Docs index — everything in one place

This folder is the consolidated home of all project documentation. Per-package
docs live with their code (see below) and are indexed here so nothing is found
by accident. How to maintain all of it: [`maintenance.md`](maintenance.md).

## Start here

| Doc | What it is |
|---|---|
| [`architecture.md`](architecture.md) | System architecture & alignment: intent, architecture, codebase inventory, gaps. Start here for the present state. |
| [`project-plan.md`](project-plan.md) | Project plan: architecture, tech stack, model catalog, milestones, locked decisions. |
| [`memory-pipeline.md`](memory-pipeline.md) | Memory-pipeline tech plan (per-message pipeline, SQLite schema, caches, phases 0–5). |
| [`backlog.md`](backlog.md) | Live backlog: every gap in priority order. Source of truth for "what's missing". |
| [`gap-ledger.md`](gap-ledger.md) | Honest ledger of asked-vs-built, plus dated re-audits. |
| [`audits/2026-11-04-alignment.md`](audits/2026-11-04-alignment.md) | Latest audit: docs-vs-code alignment (P0/P1 fix pass logged, counts corrected). |
| [`audits/2026-10-20-logical-flow-review.md`](audits/2026-10-20-logical-flow-review.md) | Earlier audit: logical review of every flow (36 P0 · ~100 P1 · 14 P2 — largely fixed since, see 2026-11-04). |
| [`audits/2026-10-20-consolidation.md`](audits/2026-10-20-consolidation.md) | Earlier audit: app-vs-docs gaps and code missed by docs, with evidence. |

## Build, ship, launch

| Doc | What it is |
|---|---|
| [`android-build.md`](android-build.md) | Local toolchain (`.toolchain/`), debug + signed release APKs, troubleshooting. |
| [`development-runtime.md`](development-runtime.md) | Development & runtime architecture: topology, prerequisites, workflows, env vars, ports, verification. |
| [`on-device-latency.md`](on-device-latency.md) | Shared-KV prefix forking, latency traces, non-destructive classifier, and experimental n-gram speculation phone acceleration. |
| [`app-store-checklist.md`](app-store-checklist.md) | Play Store + App Store requirements and how this app meets each one. |
| [`marketing.md`](marketing.md) | Positioning, competitors, launch sequence, SEO plan, Play listing, Data Safety form. |
| [`sota-gap-analysis.md`](sota-gap-analysis.md) | Academic SOTA gap analysis (MemGPT, RAG, on-device inference) vs our architecture. |
| [`phase2-plan.md`](phase2-plan.md) | Phase-2 feature plan (branching, context, export, background, notifications, perf). |
| [`plans/2026-09-23-backend-accounts-sync-share.md`](plans/2026-09-23-backend-accounts-sync-share.md) | Approved backend design (accounts, sync, share). Implemented; see `server/`. |

## Per-package docs (live with the code)

| Doc | What it is |
|---|---|
| [`../app/README.md`](../app/README.md) | Mobile app: stack, layout, memory pipeline, running, APKs, native-module notes. |
| [`../app/scripts/eval/README.md`](../app/scripts/eval/README.md) | Response eval harness: prompt/grounding quality loop against local llama.cpp. Latest report: `app/scripts/eval/reports/latest.md`. |
| [`../app/scripts/analyze/README.md`](../app/scripts/analyze/README.md) | Grades a device conversation backup: what failed and which file to change. |
| [`../app/src/dev/quality/README.md`](../app/src/dev/quality/README.md) | On-device Quality Lab (debug builds): the checks, the hard-question bench, the report. |
| [`../server/README.md`](../server/README.md) | Backend: stack choices, layout, run instructions. |
| [`../server/API_CONTRACT.md`](../server/API_CONTRACT.md) | Exact REST routes, shapes, error codes. Source of truth for client–server work. |
| [`../website/README.md`](../website/README.md) | Marketing site + privacy policy: develop, build, deploy, post-launch steps. |

## Code → docs coverage map

Every source area and where it is documented. Anything marked *index-only*
is covered by this file plus code comments until it earns its own doc.

| Code | Docs |
|---|---|
| `app/src/chat/` (threads, branching, streaming, canvas, results sheet) | project-plan §3/§6, phase2-plan §1–3/§7/§9, app/README |
| `app/src/memory/` (pipeline, SQLite, recall, graph, Memory screen) | memory-pipeline, app/README "Memory pipeline", sota-gap-analysis |
| `app/src/search/` (DuckDuckGo + Bing fallback, Brave/Tavily, grounding, passages) | project-plan §2–3, memory-pipeline "Search quality", app/README, website privacy page |
| `app/src/llm/` (ExecuTorch builtin + llama.rn GGUF fallback, sanitize) | project-plan §1–2/§4, app/README |
| `app/src/models/` (catalog, picker, storage meter, GGUF registration) | project-plan §4, phase2-plan §5, app/README |
| `app/src/personas/` (8 system-prompt presets + slash commands) | project-plan §3.5, app/README |
| `app/src/browser/` (multi-tab WebView, send-tab-to-chat) | project-plan §3.2, app/README |
| `app/src/sync/` + `app/src/account/` (auth, sync engine, share/import) | backend plan, server/API_CONTRACT.md, app/README |
| `app/src/settings/` (providers, keys, memory notes, backup, delete-account) | project-plan §3, backend plan, app/README |
| `app/src/backup/` (full backup to user-chosen folder, restore/merge) | marketing §6, index-only |
| `app/src/export/` (thread/message → .md/.pdf via share sheet) | phase2-plan §4, app/README |
| `app/src/store/` (chat tree, settings, memory; MMKV + SecureStore key) | phase2-plan §8, project-plan §2, app/README |
| `app/src/network/` (offline detection, offline banners) | project-plan §3.6, app/README, index-only |
| `app/src/notifications/` (download-complete, response-ready) | phase2-plan §6, index-only |
| `app/src/onboarding/` (first-run explainer) | gap-ledger §3, index-only |
| `app/src/attachments/` (text-file context chips, binary refusal) | gap-ledger §3, app/README, index-only |
| `app/src/logging/` + `app/src/chat/TraceSheet.tsx` (per-turn trace viewer) | index-only |
| `app/src/ui/`, `app/src/theme/` (Icon, Sheet, ScreenHeader, dark mode) | phase2-plan §9, index-only |
| `app/src/navigation/` (native-stack + sidebar shell, onboarding gate) | index-only |
| `app/scripts/eval/` (response eval, cases, fixtures, reports) | eval README, marketing §4 |
| `app/scripts/analyze/` (device backup → answer-quality report) | analyze README, app/src/dev/quality README |
| `app/src/dev/quality/` (answer checks, hard-question bench, Quality Lab) | app/src/dev/quality README, app/scripts/eval README |
| `server/src/` + `server/migrations/` + `server/tests/` | server/README, server/API_CONTRACT.md, backend plan |
| `website/src/` (home, privacy policy, blog, changelog, waitlist form, SEO routes) | website/README, marketing §5–7 |
