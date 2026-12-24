/** FAQ shown on the home page and emitted as FAQPage structured data (must stay identical). */
export const faq: { q: string; a: string }[] = [
  {
    q: "Does it really work without internet?",
    a: "Yes. The first time you chat, the app downloads the AI model, which is about 800 MB. After that you can turn on airplane mode and keep chatting. Search, browsing, model downloads, sync and sharing need a connection.",
  },
  {
    q: "What actually leaves my phone?",
    a: "By default, nothing you type. If you tap Search, or ask about something that changes (news, prices, weather), your question goes straight from your phone to a search engine, and the app reads the top pages. That never passes through a server of ours. If you turn on sync, your chats go to the sync server you sign in to. Share links also send a snapshot to your server.",
  },
  {
    q: "Do I need an account?",
    a: "No. You can use the app forever without signing up. An account only exists to sync chats between your own devices, and you can delete it from the app at any time.",
  },
  {
    q: "Is it as smart as ChatGPT?",
    a: "No, and we'd rather tell you that up front. A model small enough to run on a phone is great for everyday questions, writing help, explaining things and planning. It's weaker at long, multi-step reasoning and specialist knowledge. For anything recent, turn on Search and it reads the web for you.",
  },
  {
    q: "Which phones does it run on?",
    a: "Android phones from the last few years with at least 4 GB of RAM. More RAM lets you use the bigger optional models. An iPhone version is planned but not out yet.",
  },
  {
    q: "Do you train AI on my chats?",
    a: "No. Inference runs on your phone. If you enable sync, the server operator can read synced data.",
  },
  {
    q: "How do I back up or move my chats?",
    a: "Settings, then Backup. Save everything to one file in a folder you pick, like Downloads or a USB drive. Load that file on any phone to get your chats back. You can also save a single chat from its menu.",
  },
  {
    q: "What happens if I delete the app?",
    a: "Uninstalling removes local app data. Exported backups and server copies remain. Save a backup first if you want to keep them, or turn on sync.",
  },
];
