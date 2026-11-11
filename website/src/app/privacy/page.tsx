import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl, site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What Personal Smart AI does with your data, in plain English. Chats stay encrypted on your phone. No analytics, no ads, no selling data. Here is every case where something leaves your device.",
  alternates: { canonical: "/privacy/" },
  openGraph: {
    url: "/privacy/",
    title: `Privacy policy · ${site.name}`,
    images: ["/opengraph-image"],
  },
};

const sections = [
  ["summary", "The short version"],
  ["on-device", "What stays on your phone"],
  ["network", "When the app uses the internet"],
  ["sync", "Optional account and sync"],
  ["sharing", "Share links"],
  ["backups", "Backups"],
  ["permissions", "Permissions"],
  ["never", "Things we never do"],
  ["health", "Health and support personas"],
  ["children", "Children"],
  ["rights", "Your rights"],
  ["security", "How we protect your data"],
  ["website", "This website"],
  ["changes", "Changes and contact"],
] as const;

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-16 scroll-mt-24 text-2xl font-bold tracking-tight text-foreground">
      {children}
    </h2>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-8 text-lg font-semibold text-foreground">{children}</h3>;
}

export default function PrivacyPage() {
  const updated = new Date(`${site.privacyUpdated}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <article className="mx-auto max-w-3xl px-5 pt-14 pb-24 text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_li]:mt-2 [&_p]:mt-4 [&_strong]:text-foreground [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: site.name, item: absoluteUrl("/") },
            { "@type": "ListItem", position: 2, name: "Privacy policy", item: absoluteUrl("/privacy/") },
          ],
        }}
      />
      <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">Privacy policy</h1>
      <p className="text-sm">
        Last updated {updated}. Applies to the {site.name} Android app, the optional sync server and
        this website.
      </p>

      <nav aria-label="On this page" className="mt-8 rounded-2xl border p-6">
        <p className="!mt-0 text-sm font-semibold text-foreground">On this page</p>
        <ol className="mt-3 list-decimal gap-x-8 pl-5 text-sm sm:columns-2">
          {sections.map(([id, label]) => (
            <li key={id} className="!mt-1.5">
              <a href={`#${id}`} className="!text-muted-foreground !no-underline hover:!text-foreground hover:!underline">
                {label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <section id="summary" className="mt-10 scroll-mt-24 rounded-2xl bg-muted/70 p-6">
        <h2 className="text-xl font-bold text-foreground">The short version</h2>
        <ul>
          <li>
            <strong>Your chats live on your phone,</strong> encrypted. We don&apos;t have a copy.
          </li>
          <li>
            <strong>The AI runs on your phone.</strong> Chatting works with no internet at all.
          </li>
          <li>
            <strong>Web search is direct.</strong> When you search, your question goes from your
            phone to the search engine. It never passes through us.
          </li>
          <li>
            <strong>No account needed.</strong> Sync is optional, and you can run the server
            yourself.
          </li>
          <li>
            <strong>No analytics, no ads, no trackers, no selling data, no training on your chats.</strong>
          </li>
          <li>
            <strong>One honest caveat:</strong> if you turn on sync, your synced chats sit on that
            server without end-to-end encryption. Details below.
          </li>
        </ul>
      </section>

      <H2 id="on-device">1. What stays on your phone</H2>
      <p>Everything you create in the app is stored only on your phone:</p>
      <ul>
        <li>your conversations, including every edited and regenerated version</li>
        <li>pinned memory notes</li>
        <li>settings, like your default persona, model and search provider</li>
        <li>API keys for Brave or Tavily search, if you add them</li>
        <li>the AI models you download</li>
      </ul>
      <p>
        This data is encrypted with <strong>AES-256</strong>. The encryption key is generated on
        your phone and kept in the Android Keystore, the phone&apos;s hardware-backed key storage,
        separate from the data it protects. Sign-in tokens, if you use sync, are kept in the same
        secure storage.
      </p>
      <p>
        If you uninstall the app, all of this is deleted with it. We can&apos;t recover it for you,
        because we never had it. Save a <a href="#backups">backup</a> first if you want to keep your
        chats.
      </p>

      <H2 id="network">2. When the app uses the internet</H2>
      <p>
        The app connects to the internet in exactly the four cases below. In each one, your phone
        talks to the other party directly. Nothing is routed through servers of ours.
      </p>

      <H3>Downloading AI models</H3>
      <p>
        The first time you use a model, the app downloads it from <strong>Hugging Face</strong>{" "}
        (huggingface.co), where the models are published. Like any download, Hugging Face sees your
        IP address and which file you asked for. Hugging Face also counts downloads through a
        standard request the download library makes. See{" "}
        <a href="https://huggingface.co/privacy" target="_blank" rel="noopener">
          Hugging Face&apos;s privacy policy
        </a>
        .
      </p>
      <p>
        The library the app uses to run models (react-native-executorch, made by Software Mansion)
        can send anonymous download statistics to its makers. <strong>We switched that off.</strong>
      </p>

      <H3>Web search</H3>
      <p>
        Search only runs when you tap <strong>Search</strong> in the message box, or when your
        question is clearly about something current (news, prices, weather, &ldquo;today&rdquo;).
        When it runs:
      </p>
      <ul>
        <li>
          Your <strong>question</strong> — plus a few topic words from the previous turn when you ask a follow-up, never your full chat history — is sent to the search engine:{" "}
          <strong>DuckDuckGo</strong> by default, or <strong>Bing</strong> as a backup if
          DuckDuckGo blocks the request or returns unrelated results. If you add your own Brave or
          Tavily key, that provider is used instead, with your key.
        </li>
        <li>
          The app then opens up to four of the top results directly to read them, the same way a
          browser would.
        </li>
        <li>
          Those services see the question, your IP address and a standard browser identifier, under
          their own privacy policies:{" "}
          <a href="https://duckduckgo.com/privacy" target="_blank" rel="noopener">DuckDuckGo</a>,{" "}
          <a href="https://www.microsoft.com/privacy/privacystatement" target="_blank" rel="noopener">
            Microsoft (Bing)
          </a>
          ,{" "}
          <a href="https://search.brave.com/help/privacy-policy" target="_blank" rel="noopener">
            Brave
          </a>
          ,{" "}
          <a href="https://www.tavily.com/privacy" target="_blank" rel="noopener">Tavily</a>.
        </li>
        <li>The answer is written by the AI on your phone, from what it read.</li>
      </ul>

      <H3>The built-in browser</H3>
      <p>
        When you open a source or browse inside the app, websites load like they would in any
        browser. They may set their own cookies, which are stored on your phone.
      </p>

      <H3>Sync, if you turn it on</H3>
      <p>Covered in the next section.</p>

      <H2 id="sync">3. Optional account and sync</H2>
      <p>
        You never need an account. It exists only to keep chats in step across your own devices.
        Sync talks to the server address shown in Settings, which can be one you run yourself. The
        server code is designed for that.
      </p>
      <p>
        <strong>What the sync server stores:</strong>
      </p>
      <ul>
        <li>your email address</li>
        <li>
          your password, only as a bcrypt hash (cost factor 12 or higher). Nobody can read the
          original.
        </li>
        <li>sign-in session tokens, also stored only as hashes</li>
        <li>your conversations, with all versions</li>
        <li>pinned memory notes</li>
        <li>your default persona, model and search provider</li>
      </ul>
      <p>
        <strong>What it never stores:</strong> search API keys (the app refuses to send them, and
        the server rejects them), your location, contacts, device identifiers or any analytics.
      </p>
      <div className="mt-6 border-l-4 border-amber-500 py-1 pl-4">
        <p className="!mt-0">
          <strong>Please read this part.</strong> Synced chats are encrypted in transit (HTTPS) and
          stored in a database, but they are <strong>not end-to-end encrypted</strong>. Whoever
          operates the sync server can technically read them. That&apos;s why sync is off by
          default, and why you can point it at your own server.
        </p>
      </div>
      <p>
        <strong>Server logs</strong> record the time, the type of request, the path and the result.
        They do not record your IP address or message content, and share-link codes are blanked
        out.
      </p>
      <p>
        <strong>How long it&apos;s kept:</strong> until you delete it. A chat you delete is removed
        from the server on the next sync. A small deletion marker stays for 30 days so your other
        devices learn about it. Deleting your account (in Settings, or on the server&apos;s
        delete-account page) removes your account and everything linked to it immediately, with no
        grace period.
      </p>
      <p>
        Changing your password signs out all your other devices.
      </p>

      <H2 id="sharing">4. Share links</H2>
      <p>
        If you&apos;re signed in, you can create a link to a read-only copy of a chat. Anyone with
        the link can read that copy until you revoke it. The link is long and random, but treat it
        like the chat itself.
      </p>

      <H2 id="backups">5. Backups</H2>
      <p>
        Settings → Backup saves your chats, memory and preferences to a single file in a folder you
        pick. It never goes online. Two things to know:
      </p>
      <ul>
        <li>
          Backup files are <strong>not encrypted</strong>. Anyone who gets the file can read your
          chats, so keep it somewhere safe.
        </li>
        <li>API keys and sign-in tokens are never put in a backup.</li>
      </ul>

      <H2 id="permissions">6. Permissions</H2>
      <p>The app asks Android for very little:</p>
      <ul>
        <li>
          <strong>Internet:</strong> for model downloads, web search, the browser and optional sync
        </li>
        <li>
          <strong>Notifications (optional):</strong> to tell you a long reply or download finished
          while the app was in the background. They are created on your phone, so no push service
          is involved.
        </li>
        <li>
          <strong>Vibration:</strong> for small haptic taps
        </li>
      </ul>
      <p>
        It does not use your camera, microphone, location, contacts or photos. Files are only read
        when you pick one yourself, through Android&apos;s own file picker.
      </p>

      <H2 id="never">7. Things we never do</H2>
      <ul>
        <li>sell, rent or trade your data</li>
        <li>show ads or work with ad networks</li>
        <li>use analytics, crash reporters or tracking SDKs</li>
        <li>train AI models on your conversations</li>
        <li>read your chats. On your phone we can&apos;t, and on a sync server we have no reason to.</li>
      </ul>

      <H2 id="health">8. Health and support personas</H2>
      <p>
        The Health and Psychological Support personas give general information and a place to think
        out loud. They are not a doctor or a therapist, and they can be wrong. If you&apos;re in
        crisis, please contact local emergency services or a crisis line. These conversations get
        the same protection as every other chat: on your phone and encrypted.
      </p>

      <H2 id="children">9. Children</H2>
      <p>
        The app isn&apos;t made for children under 13, and we don&apos;t knowingly collect anything
        from them. Since the app doesn&apos;t collect personal data unless you create a sync
        account, the main case is an account. If you believe a child has created one, contact us
        and we&apos;ll delete it.
      </p>

      <H2 id="rights">10. Your rights</H2>
      <p>
        Wherever you live, including under the GDPR (EU/UK), the CCPA (California) and India&apos;s
        Digital Personal Data Protection Act, 2023, you can:
      </p>
      <ul>
        <li>
          <strong>see and export</strong> your data. It&apos;s on your phone, and Settings → Backup
          gives you all of it as one file.
        </li>
        <li>
          <strong>correct or delete</strong> it: edit or delete chats in the app, or delete your sync
          account and everything on the server.
        </li>
        <li>
          <strong>take it elsewhere:</strong> the backup is plain JSON, so any developer can read
          it.
        </li>
        <li>
          <strong>ask us questions or complain:</strong> email{" "}
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>. You can also complain to
          your local data protection authority.
        </li>
      </ul>

      <H2 id="security">11. How we protect your data</H2>
      <ul>
        <li>AES-256 encryption on the phone, with the key in the Android Keystore</li>
        <li>
          HTTPS for search and model downloads, and for sync whenever your server address starts
          with https://
        </li>
        <li>
          passwords hashed with bcrypt; session tokens stored only as hashes and replaced every
          time they&apos;re refreshed
        </li>
        <li>reused session tokens are detected and the whole session is revoked</li>
        <li>sign-in attempts are rate limited and lock out after repeated failures</li>
      </ul>
      <p>
        No system is perfectly secure. If you find a vulnerability, please email{" "}
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and we&apos;ll respond
        quickly.
      </p>

      <H2 id="website">12. This website</H2>
      <p>
        This site has no cookies, no analytics and no third-party scripts or fonts. Like any website,
        the company that hosts it may keep standard server logs, such as IP addresses, for security,
        under its own privacy policy.
      </p>

      <H2 id="changes">13. Changes and contact</H2>
      <p>
        If we change this policy, we&apos;ll update the date at the top. If a change affects what
        leaves your phone, we&apos;ll also say so in the app before it takes effect.
      </p>
      <p>
        Questions? Email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>

      <p className="mt-16 text-sm">
        <Link href="/">← Back to {site.name}</Link>
      </p>
    </article>
  );
}
