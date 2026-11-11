/**
 * Route-and-content tests for the blog, changelog, and waitlist form.
 *
 * Same setup as copy-regression.test.mjs: plain `node --test`, files read as
 * text. Run: `npm test` in website/.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(p, "utf8");

const postsSrc = read(join(websiteRoot, "src/lib/posts.ts"));
const bodiesSrc = read(join(websiteRoot, "src/lib/post-content.tsx"));
const sitemapSrc = read(join(websiteRoot, "src/app/sitemap.ts"));
const slugSrc = read(join(websiteRoot, "src/app/blog/[slug]/page.tsx"));
const headerSrc = read(join(websiteRoot, "src/components/site-header.tsx"));
const footerSrc = read(join(websiteRoot, "src/components/site-footer.tsx"));
const homeSrc = read(join(websiteRoot, "src/app/page.tsx"));
const formSrc = read(join(websiteRoot, "src/components/waitlist-form.tsx"));
const changelogSrc = read(join(websiteRoot, "src/lib/changelog.ts"));
const privacySrc = read(join(websiteRoot, "src/app/privacy/page.tsx"));

const slugs = [...postsSrc.matchAll(/slug: "([^"]+)"/g)].map((m) => m[1]);

describe("blog", () => {
  it("ships all 8 planned posts", () => {
    assert.equal(slugs.length, 8);
  });

  it("every post slug has a body and static metadata", () => {
    for (const slug of slugs) {
      assert.match(bodiesSrc, new RegExp(`"${slug}": \\(\\) =>`));
      assert.match(postsSrc, new RegExp(`slug: "${slug}"[\\s\\S]{0,400}isoDate: "\\d{4}-\\d{2}-\\d{2}"`));
    }
  });

  it("has index and dynamic post routes", () => {
    assert.ok(existsSync(join(websiteRoot, "src/app/blog/page.tsx")));
    assert.ok(existsSync(join(websiteRoot, "src/app/blog/[slug]/page.tsx")));
  });

  it("posts are stored oldest-first (newer/older nav depends on it)", () => {
    const dates = [...postsSrc.matchAll(/isoDate: "(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);
    assert.deepEqual(dates, [...dates].sort());
  });

  it("newer/older nav follows oldest-first order", () => {
    assert.match(slugSrc, /const older = index > 0 \? posts\[index - 1\]/);
    assert.match(slugSrc, /const newer = index < posts\.length - 1 \? posts\[index \+ 1\]/);
  });

  it("sitemap dates /blog/ from the newest post", () => {
    assert.match(sitemapSrc, /posts\[posts\.length - 1\]\?\.isoDate/);
  });

  it("no post reintroduces the unverified 800 MB figure", () => {
    assert.doesNotMatch(bodiesSrc, /800\s?MB/);
  });

  it("post dates are not in the future", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const m of postsSrc.matchAll(/isoDate: "(\d{4}-\d{2}-\d{2})"/g)) {
      assert.ok(m[1] <= today, `${m[1]} is in the future`);
    }
  });
});

describe("changelog", () => {
  it("has a data file, a page, and at least one entry", () => {
    assert.ok(existsSync(join(websiteRoot, "src/app/changelog/page.tsx")));
    assert.match(changelogSrc, /version: ".+"/);
    assert.match(changelogSrc, /changes: \[/);
  });
});

describe("cross-links", () => {
  it("sitemap covers blog, posts, and changelog", () => {
    assert.match(sitemapSrc, new RegExp('"/blog/"'));
    assert.match(sitemapSrc, new RegExp('`/blog/\\$\\{post\\.slug\\}/`'));
    assert.match(sitemapSrc, new RegExp('"/changelog/"'));
  });

  it("header links the blog, footer links blog and changelog", () => {
    assert.match(headerSrc, new RegExp('href: "/blog/"'));
    assert.match(footerSrc, new RegExp('href="/blog/"'));
    assert.match(footerSrc, new RegExp('href="/changelog/"'));
  });
});

describe("waitlist form", () => {
  it("home shows the form while in beta mode", () => {
    assert.match(homeSrc, /WaitlistForm/);
    assert.match(homeSrc, /cta\.external \? \(/);
  });

  it("validates, composes a signup email, and confirms", () => {
    assert.match(formSrc, /doesn't look like an email/);
    assert.match(formSrc, /Beta waitlist signup/);
    assert.match(formSrc, /role="status"/);
    assert.match(formSrc, /role="alert"/);
  });

  it("sends nothing anywhere except the user's own mail app", () => {
    assert.doesNotMatch(formSrc, /fetch\(/);
    assert.match(formSrc, /window\.location\.href = `mailto:/);
  });
});

describe("canonical policy links", () => {
  it("links the canonical Microsoft privacy statement (verified 200)", () => {
    assert.match(privacySrc, /https:\/\/www\.microsoft\.com\/privacy\/privacystatement/);
    assert.doesNotMatch(privacySrc, /privacy\.microsoft\.com\/privacystatement/);
  });
});
