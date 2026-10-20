export interface ChangelogEntry {
  version: string;
  date: string;
  isoDate: string;
  /** Short lines, newest first inside each entry. */
  changes: string[];
}

/**
 * Ship visibly (docs/marketing.md §4): one entry per release, newest first.
 * Keep entries to what actually shipped — this page is linked from the footer.
 */
export const changelog: ChangelogEntry[] = [
  {
    version: "1.0 (beta)",
    date: "October 2026",
    isoDate: "2026-10-20",
    changes: [
      "First public beta: offline chat with three built-in models (fast default, quality pick, deeper reasoning) plus custom GGUF import.",
      "Live web answers with numbered sources: DuckDuckGo by default, Bing backup, optional Brave/Tavily keys.",
      "Thread branching with edit, regenerate, and version history; per-thread model and persona.",
      "On-device memory: pinned notes, learned facts, and a Memory screen to review everything.",
      "One-file backup and restore, chat export to Markdown and PDF.",
      "Optional sync account with share links; in-app and web account deletion.",
    ],
  },
];
