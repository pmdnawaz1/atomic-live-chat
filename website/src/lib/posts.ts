export interface PostMeta {
  slug: string;
  title: string;
  date: string;
  /** ISO date, for the sitemap and article metadata. */
  isoDate: string;
  excerpt: string;
  minutes: number;
}

/**
 * One solid post a week (docs/marketing.md §5). Each answers one real
 * question, in the site's voice: plain, specific, honest about limits.
 * Bodies live in post-content.tsx, keyed by slug.
 */
export const posts: PostMeta[] = [
  {
    slug: "do-ai-chat-apps-read-your-conversations",
    title: "Do AI chat apps read your conversations?",
    date: "October 5, 2026",
    isoDate: "2026-10-05",
    excerpt: "What the big apps actually keep, and what has to be true for the answer to be no.",
    minutes: 5,
  },
  {
    slug: "ai-assistant-with-no-internet",
    title: "How to use an AI assistant with no internet",
    date: "October 6, 2026",
    isoDate: "2026-10-06",
    excerpt: "The airplane-mode test: what works offline, what needs a connection, and why.",
    minutes: 4,
  },
  {
    slug: "chatgpt-vs-on-device-ai",
    title: "ChatGPT vs on-device AI: what you give up, what you get",
    date: "October 8, 2026",
    isoDate: "2026-10-08",
    excerpt: "An honest trade: the biggest cloud models are smarter. Here's what you get back.",
    minutes: 5,
  },
  {
    slug: "best-private-ai-apps-android-2026",
    title: "The best private AI apps for Android in 2026",
    date: "October 10, 2026",
    isoDate: "2026-10-10",
    excerpt: "A fair look at the offline options, including the rivals — and where each fits.",
    minutes: 6,
  },
  {
    slug: "on-device-ai-todays-news",
    title: "How on-device AI answers questions about today's news",
    date: "October 12, 2026",
    isoDate: "2026-10-12",
    excerpt: "A small model plus live web search, with sources you can check yourself.",
    minutes: 4,
  },
  {
    slug: "your-data-never-leaves-your-phone",
    title: 'What "your data never leaves your phone" should actually mean',
    date: "October 14, 2026",
    isoDate: "2026-10-14",
    excerpt: "A checklist for judging the claim — including ours.",
    minutes: 5,
  },
  {
    slug: "how-much-ram-to-run-ai-on-phone",
    title: "How much RAM do you need to run AI on a phone?",
    date: "October 16, 2026",
    isoDate: "2026-10-16",
    excerpt: "Model sizes, RAM, and why the default model here targets 3 GB phones.",
    minutes: 4,
  },
  {
    slug: "back-up-ai-chats-without-cloud",
    title: "How to back up your AI chats without a cloud",
    date: "October 19, 2026",
    isoDate: "2026-10-19",
    excerpt: "One file, your folder, no account: backups that stay yours.",
    minutes: 4,
  },
];
