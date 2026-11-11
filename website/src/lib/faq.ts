/** FAQ shown on the home page and emitted as FAQPage structured data (must stay identical). */
export const faq: { q: string; a: string }[] = [
  {
    q: "Does it really work without internet?",
    a: "Yes. The first time you chat, the app downloads an AI model — each model is a separate download, so use Wi-Fi. After that you can turn on airplane mode and keep chatting. The only things that need a connection are model downloads, web search, pages you open in the in-app browser, and the optional sync between your devices.",
  },
  {
    q: "What actually leaves my phone?",
    a: "By default, nothing you type. If you tap Search, or ask about something that changes (news, prices, weather), your question goes straight from your phone to a search engine, and the app reads the top pages. That never passes through a server of ours. If you turn on sync, your chats go to the sync server you sign in to. That's it.",
  },
  {
    q: "Do I need an account?",
    a: "No. You can use the app forever without signing up. An account only exists to sync chats between your own devices, and you can delete it from the app at any time.",
  },
  {
    q: "Is it as smart as ChatGPT?",
    a: "No, and we'd rather tell you that up front. A model small enough to run on a phone is great for everyday questions, writing help, explaining things and planning. It's weaker at long, multi-step reasoning and specialist knowledge. For anything recent, Search is already on and reads the web for you.",
  },
  {
    q: "Which phones does it run on?",
    a: "Android phones from the last few years. The default model is built for phones with 3 GB of RAM; more RAM lets you use the bigger optional models. An iPhone version is planned but not out yet.",
  },
  {
    q: "Do you train AI on my chats?",
    a: "We can't. Your chats are on your phone, not with us. Even if you turn on sync, we have no analytics, no data deals and no training pipeline.",
  },
  {
    q: "How do I back up or move my chats?",
    a: "Settings, then Backup. Save everything to one file in a folder you pick, like Downloads or a USB drive. Load that file on any phone to get your chats back. You can also save a single chat from its menu.",
  },
  {
    q: "What happens if I delete the app?",
    a: "Your chats go with it, because they only ever lived on your phone. Save a backup first if you want to keep them, or turn on sync.",
  },
];
