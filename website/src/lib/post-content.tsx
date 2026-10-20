import type { ReactNode } from "react";
import Link from "next/link";
import { H2, List, Note, P, Prose, Quote, Strong } from "@/components/prose";

/**
 * Blog bodies, keyed by slug (see lib/posts.ts). Plain static JSX — no MDX
 * dependency, no client JavaScript. Keep the marketing.md §5 voice: plain,
 * specific, honest about limits, consistent with the corrected site claims
 * (four network cases, per-model downloads, 3 GB default, topic words).
 */
export const postBodies: Record<string, () => ReactNode> = {
  "do-ai-chat-apps-read-your-conversations": () => (
    <Prose>
      <P>
        Short answer: most of them can. When you chat with a cloud AI, your words
        travel to someone else&apos;s server, get logged there, and — depending on
        the provider&apos;s settings — may be reviewed by staff or used to train the
        next model. The privacy pages say this openly; almost nobody reads them.
      </P>
      <H2>What the big apps actually keep</H2>
      <List
        items={[
          <>
            <Strong>Your conversation history</Strong>, tied to your account, kept
            indefinitely unless you delete it — and sometimes for a while after.
          </>,
          <>
            <Strong> derived data</Strong>: what you ask about reveals health worries,
            money trouble, work projects. That profile is valuable even when it is
            never sold.
          </>,
          <>
            <Strong>Training copies</Strong>, unless you find and flip the opt-out.
            Free tiers are the most likely to train on your chats.
          </>,
        ]}
      />
      <P>
        None of this requires malice. Cloud AI runs on servers the company pays
        for, and logs are how software gets debugged and improved. The problem is
        structural: if your words leave your phone, you are trusting a policy, and
        policies change.
      </P>
      <H2>When the answer can honestly be no</H2>
      <P>
        An app can only promise your chats stay private if the chats never leave
        in the first place. That means the model runs on your phone, history is
        stored encrypted on your phone, and there is no account to tie anything
        to. There is a companion checklist for judging that claim — including
        ours —{" "}
        <Link className="underline" href="/blog/your-data-never-leaves-your-phone/">
          here
        </Link>
        .
      </P>
      <Note>
        Personal Smart AI runs its models on your phone and stores chats encrypted
        there. There are exactly four situations where anything leaves the phone —
        model downloads, web searches you trigger, pages you open, and optional
        sync — all described on the privacy page.
      </Note>
    </Prose>
  ),

  "ai-assistant-with-no-internet": () => (
    <Prose>
      <P>
        Put your phone in airplane mode and open most AI apps: you get a spinner,
        then an error. The model lives in a data center, so no connection means
        no assistant. An on-device assistant flips that — the test below is the
        fastest way to feel the difference.
      </P>
      <H2>The airplane-mode test</H2>
      <List
        items={[
          <>Turn on airplane mode (or pull the SIM — same thing).</>,
          <>Ask something from general knowledge: explain a concept, draft a message, plan a meal.</>,
          <>Then ask about today: the score, the price, the news.</>,
        ]}
      />
      <P>
        The first kind of question should work perfectly offline. The second kind
        can&apos;t — nobody&apos;s memory includes today — and an honest app tells you so
        instead of guessing. With a connection back, the same app can look the
        answer up and show its sources.
      </P>
      <H2>What needs a connection, exactly</H2>
      <P>
        Four things, and only four: downloading a model the first time, a web
        search you explicitly trigger, pages you open in the in-app browser, and
        the optional sync account. Everything else — every chat, every persona,
        your pinned memory — works in a basement.
      </P>
      <Quote>
        If an app claims to work offline but won&apos;t answer a single question in
        airplane mode, the claim is marketing. Test it.
      </Quote>
    </Prose>
  ),

  "chatgpt-vs-on-device-ai": () => (
    <Prose>
      <P>
        Let&apos;s not pretend: the biggest cloud models are smarter than anything
        that fits on a phone today. They reason longer, know more, and handle
        harder problems. If raw intelligence is all you care about, use them. This
        post is about what you get in exchange for accepting a smaller model.
      </P>
      <H2>What you give up</H2>
      <List
        items={[
          <>Depth on hard reasoning: long proofs, tricky debugging, subtle analysis.</>,
          <>Breadth of memorized knowledge — though live search closes much of this gap.</>,
          <>Speed on old phones: a 2021 mid-ranger streams at reading pace, not faster.</>,
        ]}
      />
      <H2>What you get</H2>
      <List
        items={[
          <>
            <Strong>Privacy with no trust required.</Strong> Chats that never leave
            the phone can&apos;t leak, be subpoenaed from a server, or train next
            year&apos;s model.
          </>,
          <>
            <Strong>Offline reliability.</Strong> Flights, rural signal, dead
            campus Wi-Fi — the assistant is just there.
          </>,
          <>
            <Strong>No account, no subscription, no ads.</Strong> Nothing to sign
            up for and nothing metering you.
          </>,
        ]}
      />
      <P>
        For everyday help — writing, explaining, planning, thinking things
        through — most people find the smaller model is plenty, especially when
        it can check the web for current facts. The honest pitch isn&apos;t
        &quot;smarter than ChatGPT&quot;. It&apos;s &quot;there when ChatGPT can&apos;t be, and
        private in a way it structurally can&apos;t match&quot;.
      </P>
    </Prose>
  ),

  "best-private-ai-apps-android-2026": () => (
    <Prose>
      <P>
        A fair roundup, rivals included — because an honest comparison is worth
        more than a rigged one, and the right app depends on what you value.
      </P>
      <H2>The field</H2>
      <List
        items={[
          <>
            <Strong>PocketPal AI.</Strong> The most popular offline option by far
            (500K+ downloads), free and open source, runs any GGUF model from
            Hugging Face. Feels like a tool for tinkerers; no built-in web
            search. Pick it if you want maximum model choice.
          </>,
          <>
            <Strong>Google AI Edge Gallery.</Strong> Google&apos;s experimental
            showcase for on-device Gemma. Fast on supported chips, but labeled a
            beta — and its store listing declares device ID, diagnostics, and
            coarse location collection.
          </>,
          <>
            <Strong>MLC Chat.</Strong> Very fast on flagship chips, free and open
            source. Bare-bones interface and quiet maintenance lately.
          </>,
          <>
            <Strong>Smaller GGUF runners</Strong> (LocalAI, OfflineLLM and
            others). Some impressively strict — OfflineLLM requests zero network
            permissions. Generally rough around the edges, no live information.
          </>,
          <>
            <Strong>Personal Smart AI</Strong> (this one). Private and offline
            like the rest, plus live web answers with sources and a
            ChatGPT-style interface. Trade-off: three built-in models instead of
            PocketPal&apos;s everything (plus custom GGUF import), Android only
            for now.
          </>,
        ]}
      />
      <P>
        iPhone owners have polished paid options (Private LLM, Enclave AI) that
        don&apos;t exist on Android — which is exactly the gap this app tries to
        fill: private, offline, current, and familiar, on the platform where
        that combination was missing.
      </P>
    </Prose>
  ),

  "on-device-ai-todays-news": () => (
    <Prose>
      <P>
        A phone-sized model&apos;s knowledge ends the day its training did. Ask about
        today and it has two honest options: say it doesn&apos;t know, or look it up.
        Here&apos;s how the lookup path works in this app.
      </P>
      <H2>Search first, answer second</H2>
      <List
        items={[
          <>You tap Search (or ask something freshness-shaped). The question goes straight from your phone to the search engine — DuckDuckGo by default, Bing as backup, or Brave/Tavily with your own key.</>,
          <>The app fetches the top pages, strips navigation and ads, and ranks the passages against your question.</>,
          <>The on-device model writes the answer from those passages, with numbered sources you can open yourself.</>,
        ]}
      />
      <P>
        On a follow-up, a few topic words from the previous turn ride along so
        &quot;and silver?&quot; after &quot;gold rate today&quot; searches for the right thing.
        Your chat history itself is never sent — just the question plus those
        topic words.
      </P>
      <Note>
        Snippets alone are thin, which is why the app reads the pages instead of
        quoting result blurbs. If every page fetch fails, it says the answer
        comes from snippets only — no silent downgrade.
      </Note>
    </Prose>
  ),

  "your-data-never-leaves-your-phone": () => (
    <Prose>
      <P>
        &quot;Your data never leaves your phone&quot; is a strong claim, and strong
        claims deserve a checklist. Use it on any app that makes it — including
        this one.
      </P>
      <H2>The checklist</H2>
      <List
        items={[
          <>
            <Strong>Where does inference run?</Strong> If answers need the
            internet, your words are going to a server. Airplane-mode test it.
          </>,
          <>
            <Strong>Where is history stored, and is it encrypted?</Strong> On-device
            storage should be encrypted (AES-256 here), with the key in the OS
            keychain — not next to the data.
          </>,
          <>
            <Strong>Is there an account?</Strong> No account means nothing to tie
            data to. If sync exists, it must be optional and deletable.
          </>,
          <>
            <Strong>What are the exceptions, exactly?</Strong> Every real app has
            some. Ours: model downloads, searches you trigger, pages you open,
            optional sync. Four cases, each user-initiated, each on the privacy
            page.
          </>,
          <>
            <Strong>Any analytics, ads, or crash SDKs?</Strong> Each one is a
            pipe to someone else&apos;s server. Zero here — Android vitals covers
            crashes in aggregate.
          </>,
          <>
            <Strong>Can you verify any of this?</Strong> Behavior you can test
            (airplane mode, no-account sign-in) beats promises you can&apos;t.
          </>,
        ]}
      />
      <P>
        An app that passes all six earns the sentence. One that hedges on any of
        them is selling the feeling of privacy, not the thing.
      </P>
    </Prose>
  ),

  "how-much-ram-to-run-ai-on-phone": () => (
    <Prose>
      <P>
        The short version: the default model here is built for phones with 3 GB
        of RAM, and most phones from the last few years qualify. The longer
        version is about what &quot;running a model&quot; actually costs.
      </P>
      <H2>What eats the memory</H2>
      <List
        items={[
          <>
            <Strong>The weights.</Strong> At 4-bit quantization each parameter
            costs roughly half a byte, so a 1.2B model is a few hundred
            megabytes on disk with a similar working set in RAM. Bigger models
            scale up from there — each model is a separate download, so you
            only carry what you pick.
          </>,
          <>
            <Strong>The context (KV cache).</Strong> Longer chats cost more RAM.
            Small models keep small windows (a few thousand tokens), which is
            part of why they fit.
          </>,
          <>
            <Strong>Everything else on your phone.</Strong> Android needs its
            share too, which is why the minimum is about the whole phone, not
            just the model file.
          </>,
        ]}
      />
      <H2>The practical answer</H2>
      <P>
        3 GB of RAM runs the fast default comfortably. 4 GB+ runs everything
        here including the deeper reasoning model. Below that, the app will
        still try — but expect the OS to kill background apps, and keep chats
        short. When in doubt, start with the default model: it&apos;s the one tuned
        for mid-range phones.
      </P>
    </Prose>
  ),

  "back-up-ai-chats-without-cloud": () => (
    <Prose>
      <P>
        If your chats never leave your phone, backups are your job — there&apos;s no
        server copy to rescue you. The good news: a backup doesn&apos;t need a
        cloud. It needs a file.
      </P>
      <H2>One file, your folder</H2>
      <P>
        Settings → Backup writes a single file with every chat, your pinned
        memory, and your preferences. On Android you pick the folder — Downloads,
        a USB drive, whatever — through the system picker. API keys are never
        included, so the file is safe to keep anywhere.
      </P>
      <H2>Restore and merge</H2>
      <List
        items={[
          <>Loading a backup on a fresh install brings everything back.</>,
          <>Loading one on a phone that already has chats merges: nothing is overwritten silently.</>,
          <>Keep a second copy somewhere boring — an old USB stick beats cleverness.</>,
        ]}
      />
      <P>
        Prefer syncing between your own devices instead? The optional sync
        account covers that, and account deletion wipes the server copy whenever
        you say so. But for most people, a file they control beats a service
        they trust.
      </P>
      <Note>
        Back up before switching phones, before beta updates, and any time
        you&apos;d be sad to lose a conversation. It takes ten seconds.
      </Note>
    </Prose>
  ),
};
