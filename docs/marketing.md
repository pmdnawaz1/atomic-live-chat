# Marketing and launch plan

Research done October 2026. Competitor details come from public store
listings and reviews (sources at the bottom), so re-check anything before
quoting it publicly.

## 1. What we're selling, in one breath

> A ChatGPT-style assistant that runs on your phone. It works offline, looks
> things up on the web when you ask, and never sends your chats anywhere.

Most people won't care about "on-device inference". They care about two
things:

1. **"Can I type anything into it?"** Health worries, money, relationship
   stuff, work drafts they shouldn't paste into a cloud tool. That's the
   emotional hook.
2. **"Does it actually work?"** Fast enough, useful answers, and current info
   when needed. That's what keeps them.

Every piece of marketing should hit #1 and prove #2.

### Who it's for (in order of how easy they'll be to reach)

| Who | Why they care | Where they hang out |
|---|---|---|
| Privacy-minded Android users | Already use Signal, Proton, Brave, DuckDuckGo | r/privacy, r/degoogle, r/androidapps, Hacker News, privacy YouTube |
| Local-AI hobbyists | Want models on their phone but hate fiddly apps | r/LocalLLaMA, Hugging Face, X/Twitter AI circles |
| Travelers and people with bad signal | Need an assistant offline | Travel forums, r/digitalnomad, rural users in India |
| Professionals with sensitive text | Lawyers, doctors, therapists, HR, journalists | LinkedIn, niche newsletters |
| Students | Free, works on campus Wi-Fi dead zones, no account | Instagram/YouTube shorts, college communities in India |

Start with the first two. They're small, loud and forgiving of rough edges,
and they write the reviews the bigger groups later read.

## 2. Competitors

### Offline / on-device apps (closest rivals)

| App | Platforms | Price | Strengths | Where we beat them |
|---|---|---|---|---|
| **PocketPal AI** | Android, iOS | Free, open source | Most popular (500K+ downloads), any GGUF from Hugging Face, "Pals" personas | No built-in web search; feels like a tool for tinkerers |
| **Google AI Edge Gallery** | Android, iOS | Free | Google brand, NPU-optimised Gemma | Labeled an experimental beta; its App Store listing declares device ID, diagnostics and coarse location collection |
| **MLC Chat** | Android, iOS | Free, open source | Very fast on flagship chips | Reported as barely maintained since late 2024; bare-bones UI |
| **Private LLM** | iOS, Mac | $4.99 one-time | 140+ curated models, Siri/Shortcuts | Apple only |
| **Enclave AI** | iOS, Mac | Free + $9.99/mo Pro | Polished, privacy messaging | Apple only, subscription |
| **Layla** | Android, iOS | $19.99 one-time | Companion and roleplay, voices, image generation | Different audience (companion/roleplay); has an optional cloud mode |
| **LocalAI, OfflineLLM, etc.** | Android | Free/varies | Many small GGUF runners; OfflineLLM has zero network permissions | Generally rough UX, no live info |

### Cloud chatbots (what people use today)

ChatGPT, Gemini, Claude, Perplexity, Meta AI. Far smarter, polished, need an
account (mostly), and your chats live on their servers. **Don't fight them on
intelligence.** Fight on privacy, offline and "no account".

### Our honest position

- **Gap we fill:** private and offline like PocketPal, but with **live web
  answers with sources** and a **ChatGPT-level UI**, on **Android** (where the
  polished private options like Enclave and Private LLM don't exist).
- **Where we're weaker:** model choice (3 curated built-in models plus custom GGUF import vs PocketPal's
  everything), no iOS yet, and small models are not ChatGPT-smart.

## 3. Decisions only you can make

These change the messaging, so decide them before launch:

1. **Open source or not.** It's the single strongest privacy proof
   ("don't trust us, read the code"), unlocks F-Droid and gets far more
   goodwill on r/LocalLLaMA and Hacker News. Note: `app/LICENSE` is currently
   Expo's template license, not yours.
2. **Pricing.** Options that fit the market:
   - **Free, open source, donations** (PocketPal model). Maximum reach.
   - **Free + one-time "Pro" unlock** (bigger models, custom GGUF, themes)
     at ₹299–499 / $4.99. Fits the "no subscription" ethos, and Private LLM
     proves it works.
   - **Paid sync** (hosted, end-to-end encrypted) as a small subscription
     later. Fair, because it's the one thing that costs you money to run.
   Avoid ads entirely. It would contradict the whole pitch.
3. **Hosted sync.** If you run a public sync server, the privacy policy's
   "operator can read synced chats" caveat applies to *you*. Either ship
   end-to-end encryption first or keep sync self-host only.
4. **Domain and contact email** for the website (see `app/.env.example`).

## 4. Launch sequence

### Weeks −4 to −1: get ready

- Deploy the website and submit the sitemap to Google Search Console and Bing.
- Play Console: closed testing track with at least 12 testers opted in continuously for 14 days (Google's
  requirement for new personal developer accounts).
- Fill in the Data Safety form (section 7 below), matching the privacy policy.
- Record a 30–45 s screen video: airplane mode on, ask something, get an
  answer, then turn Wi-Fi on and do a web search with sources.
- Start participating genuinely on r/LocalLLaMA and r/androidapps **now**.
  Fresh accounts that only post launches get removed.
- Collect a waitlist through the "Join the beta" button.

### Launch week

| Day | Where | Angle |
|---|---|---|
| Mon | **Uneed**, **Microlaunch** (month-long exposure) | Straight product launch |
| Tue | **r/LocalLLaMA** | Technical write-up: "How I got a 1.2B model to answer from live web results on a phone without a server". Benchmarks, the eval harness, what failed. Tool as context, not ad. |
| Wed | **Hacker News (Show HN)** | "Show HN: Private, offline ChatGPT-style app for Android with on-device web search". Be in the comments all day. Lead with the architecture and the honest limits. |
| Thu | **r/privacy**, **r/degoogle**, **r/androidapps** | The data-flow story: "here are the only four times anything leaves your phone". Check each sub's self-promo rules first. |
| Fri | **Product Hunt** | Polished assets, video, maker comment telling the why. Line up supporters beforehand, but no vote begging. |
| Weekend | **Indie Hackers**, **Peerlist**, **Fazier**, **DevHunt** | Build-in-public post, numbers from the week |

If open source: also **F-Droid** submission, GitHub README with a demo GIF,
and **Awesome lists** (awesome-local-ai, awesome-privacy).

### Weeks 2 to 12: keep it going

- **Content (SEO), one solid post a week** on the website: see section 5.
- **YouTube / shorts:** "I put ChatGPT on airplane mode" style demos. Reach out
  to privacy and Android YouTubers (small ones reply). Offer early access, not
  money.
- **India angle:** Hindi/Hinglish demo videos, "works on mid-range phones",
  student communities. Huge Android market and price-sensitive, so free
  offline AI is a real hook.
- **Respond to every review** on Play in the first two months.
- **Ship visibly:** weekly changelog posts. Momentum is marketing.

## 5. SEO plan

The site already has the technical side: metadata, canonical URLs, sitemap,
robots, Open Graph image, structured data for the app and the FAQ, fast static
pages, and no tracking.

### Keywords to target

| Intent | Examples | Page |
|---|---|---|
| Category | private AI chat app, offline AI assistant, AI without internet | Home |
| Comparison | ChatGPT alternative private, PocketPal alternative, offline ChatGPT Android | Comparison posts |
| Problem | is ChatGPT private, does ChatGPT save my chats, AI app that doesn't collect data | Blog |
| How-to | run AI on Android offline, local LLM on phone | Guides |
| Local (India) | offline AI app India, AI app without internet Hindi | Localized pages later |

### First 8 posts (each answers one real question)

1. Do AI chat apps read your conversations? What the big apps actually keep.
2. How to use an AI assistant with no internet (airplane mode test).
3. ChatGPT vs on-device AI: what you give up, what you get.
4. The best private AI apps for Android in 2026 (be fair, include rivals).
5. How on-device AI answers questions about today's news.
6. What "your data never leaves your phone" should actually mean (a checklist).
7. How much RAM do you need to run AI on a phone?
8. How to back up your AI chats without a cloud.

Write them like the site: plain, specific, honest about limits. That's what
earns links from Reddit and HN, and links are what move rankings.

## 6. Play Store listing (ready to paste)

**Title (30):** `Smart AI: Private Offline Chat`

**Short description (80):**
`ChatGPT-style AI that runs on your phone. Works offline. No account. No tracking`

**Full description:**

> An AI assistant you can tell anything, because it runs on your phone, not on
> someone else's server.
>
> WORKS OFFLINE
> The AI model lives on your device. Chat on a flight, in a basement, anywhere.
>
> ANSWERS ABOUT TODAY
> Tap Search and it checks the web straight from your phone, reads the pages and
> answers with numbered sources. Your question never passes through our servers.
>
> PRIVATE BY DESIGN
> • Chats encrypted on your phone (AES-256)
> • No account needed
> • No ads, no analytics, no trackers
> • We never sell data or train on your chats
>
> FEELS FAMILIAR
> Clean chat interface, bold answers with lists and tables, edit and regenerate,
> pinned memory, personas for writing, health info, philosophy and more.
>
> YOUR DATA, YOUR FILES
> Back up every chat to one file in a folder you choose. Export chats as PDF or
> Markdown.
>
> HONEST LIMITS
> Phone-sized AI models are great for everyday help but not as powerful as the
> biggest cloud AIs. The first launch downloads a model (each model is a separate download), so use Wi-Fi.

**Screenshots (in this order):** airplane-mode chat → web answer with sources →
"what leaves your phone" graphic → rich answer with a table → personas →
backup screen.

## 7. Data Safety form (must match the privacy policy)

Google's July 2026 policy update says data sent to third-party AI or service
providers must be disclosed. Be conservative:

- **Data collected:** only if the user creates a sync account. Email address
  (account management), messages / other user-generated content (app
  functionality). Optional, encrypted in transit, deletable in-app and on the
  web.
- **Data shared:** web search queries go to search providers (DuckDuckGo or
  Bing, or Brave/Tavily with the user's key) when the user searches. Declare
  it as "App activity → Other user-generated content", shared for app
  functionality. It's user-initiated, but declaring it costs nothing and
  matches our "here's exactly what leaves your phone" story.
- **Not collected:** location, contacts, photos, device IDs, analytics, crash
  logs.
- **Security:** data encrypted in transit; users can request deletion.
- Privacy policy URL: use the deployed URL configured in the app.

## 8. Measuring without spying

We promised no analytics, so measure with what's left:

- Play Console installs, uninstalls, ratings, crash reports (Android vitals is
  aggregate and covered by Google's own policy)
- Website visits from your host's aggregate dashboard (Cloudflare Web
  Analytics is cookie-free, but keep it off if you want to say "no analytics"
  about the site too)
- Waitlist signups, Reddit/HN upvotes and comments, GitHub stars if open source
- An in-app "Send feedback" email link, so people opt in to talking to you

**90-day targets (realistic for an indie launch):** 5,000 installs, 4.4+
rating, 500 waitlist signups before launch, one front-page HN or top-of-week
r/LocalLLaMA post.

## 9. Risks

- **"It's dumber than ChatGPT" reviews.** Set expectations everywhere (the
  site already does) and push the Search button in onboarding.
- **Copycats with bigger budgets.** Speed and honesty are the moat; ship weekly.
- **Search engines blocking scraping.** DuckDuckGo already rate-limits; the
  Bing fallback helps, and offering Brave keys in Settings is the long-term
  answer.
- **Privacy claim drift.** Every new feature that sends data off the phone has
  to update the privacy policy and Data Safety form *before* release. Make it a
  release checklist item.

## Sources

- [PocketPal AI, MLC Chat, Private LLM, Google AI Edge Gallery comparison (PromptQuorum)](https://www.promptquorum.com/local-llms/mobile-local-llms)
- [Best local LLM apps for iPhone 2026 (PromptQuorum)](https://www.promptquorum.com/power-local-llm/best-local-llm-apps-iphone-2026)
- [Google AI Edge Gallery review (PromptQuorum)](https://www.promptquorum.com/power-local-llm/google-ai-edge-gallery-review)
- [Pocket AI Lab vs PocketPal, Private LLM, Enclave, MLC Chat](https://ananasdda.github.io/pocket-ai-lab/compare/)
- [Enclave AI](https://enclaveai.app/) and [App Store listing](https://apps.apple.com/us/app/enclave-local-ai-assistant/id6476614556)
- [Layla review 2026 (PromptQuorum)](https://www.promptquorum.com/power-local-llm/layla-review)
- [OfflineLLM on GitHub](https://github.com/jegly/OfflineLLM)
- [Best offline AI apps 2026 (Yaps)](https://www.yaps.ai/blog/best-offline-ai-apps-2026)
- [Product Hunt alternatives 2026 (LaunchList)](https://getlaunchlist.com/blog/product-hunt-alternatives)
- [Uneed: Product Hunt alternatives](https://www.uneed.best/blog/uneed-a-product-hunt-alternative)
- [r/LocalLLaMA self-promotion rules (LaunchWake)](https://www.launchwake.com/channels/r-localllama)
- [Google Play Data safety section help](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- [Google Play July 2026 policy update (eCorpIT)](https://ecorpit.com/google-play-july-2026-policy-update-ai-user-data-compliance/)
