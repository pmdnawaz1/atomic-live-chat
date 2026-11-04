# Feature probes

One fire-and-forget call per user-facing functionality (`probes.ts`), from
screen mounts down to engine/sync/storage outcomes. Recorded in memory
(capped at 500 events), mirrored to the device log as `[probe] …`, and
summarised for the Quality Lab screen and the share sheet.

## Reading a report

`getProbeReport()` splits the registry three ways:

- **Fired** — the feature ran at least once this session (count, last OK/FAIL).
- **Failing** — fired with `ok=false` at least once, with the last error detail.
- **Never fired** — no call site ran. Either genuinely dead code or just an
  untested path — the manual pass decides which.

`probeReportToMarkdown()` renders the same split as Markdown for sharing.

## Running a full manual pass

1. Fresh-install (or Clear probes in the Lab) so the report starts empty.
2. Open every screen: Chat, Models, Browser, Settings, Memory, Quality Lab.
3. Chat: send, regenerate, switch versions, pick a suggestion, copy, share,
   canvas, reader, search sheet, trace view, thread settings, sidebar,
   new chat, switch/delete a thread, compact, stop a stream.
4. Models: activate, delete weights, import + delete a GGUF.
5. Browser: open/close tabs, navigate, send a page to chat.
6. Memory screen: save/delete a fact, add/delete a note.
7. Search: arm grounding and ask something current (a success plus a forced
   failure, e.g. airplane mode).
8. Settings: save/clear a key, switch provider + appearance, export/import
   a backup, delete all chats (a throwaway install!).
9. Sync: register, log out, log in, sync now, create/revoke/import a share
   link, change password, delete the account (a throwaway server!).
10. Quality Lab → Probes → Share probe report, and paste it (or the
    `[probe]` logcat lines) back for review.

## Channels

- On device: Quality Lab → Probes (counts + failing list).
- Share sheet: "Share probe report" (Markdown file, clipboard fallback).
- Logcat: `adb logcat | grep probe` (`[probe] <id> ok=0/1 [detail]`).

## Rules for new probes

- Add the id to `PROBES` in `probes.ts` first — the registry is the
  coverage contract, and the test enforces unique ids.
- `probe()`/`probeFail()` never throw; call sites must keep working if
  logging were stripped out.
- Keep details short (clipped at 160 chars) and free of secrets: no API
  keys, tokens, or passwords. Names and questions are OK — the log never
  leaves the device except by explicit share.
- Everything here is local-only: no network, no analytics.
