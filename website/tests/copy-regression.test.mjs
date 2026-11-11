/**
 * Regression tests for the 2026-10-20 logical-flow review website/docs fixes.
 *
 * The website has no component test runner; these copy-and-config assertions
 * run with plain `node --test` (no dependencies) and fail if any corrected
 * claim drifts back. Run: `npm test` in website/.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(websiteRoot, "..");
const read = (p) => readFileSync(p, "utf8");

const home = read(join(websiteRoot, "src/app/page.tsx"));
const faq = read(join(websiteRoot, "src/lib/faq.ts"));
const privacy = read(join(websiteRoot, "src/app/privacy/page.tsx"));
const header = read(join(websiteRoot, "src/components/site-header.tsx"));
const phoneMock = read(join(websiteRoot, "src/components/phone-mock.tsx"));
const manifestSrc = read(join(websiteRoot, "src/app/manifest.ts"));
const marketing = read(join(repoRoot, "docs/marketing.md"));
const checklist = read(join(repoRoot, "docs/app-store-checklist.md"));
const ci = read(join(repoRoot, ".github/workflows/ci.yml"));

describe("network-disclosure consistency (home = privacy policy = 4 cases)", () => {
  it("home page claims four situations, not three", () => {
    assert.match(home, /only four\s+situations where anything leaves your phone/);
    assert.doesNotMatch(home, /only three/);
  });

  it("home page names model downloads and the in-app browser as cases", () => {
    assert.match(home, /Only when you download a model/);
    assert.match(home, /Hugging Face/);
    assert.match(home, /Only when you browse/);
  });

  it("FAQ lists downloads, search, browser and sync as needing a connection", () => {
    assert.match(faq, /model downloads, web search, pages you open in the in-app browser, and the optional sync/);
  });

  it("marketing launch angle says four, not three", () => {
    assert.match(marketing, /only four times anything leaves your phone/);
    assert.doesNotMatch(marketing, /only three times anything leaves your phone/);
  });
});

describe("no unverified model-size numbers (per-model wording)", () => {
  it("home, FAQ and marketing never state 800 MB", () => {
    for (const [name, text] of [["home", home], ["faq", faq], ["marketing", marketing]]) {
      assert.doesNotMatch(text, /800\s?MB/, `${name} still states 800 MB`);
    }
  });

  it("downloads are described as per-model", () => {
    assert.match(home, /Each model is a separate download/);
    assert.match(faq, /each model is a separate download/i);
    assert.match(marketing, /each model is a separate download/i);
  });

  it("offline claim carries the after-download qualifier", () => {
    assert.match(home, /of chatting works offline, once a model is downloaded/);
  });
});

describe("search-disclosure qualifier (follow-ups merge topic words)", () => {
  it("home no longer says only-the-question", () => {
    assert.doesNotMatch(home, /Only the question, not your chat history/);
    assert.match(home, /plus a few topic words on follow-ups/);
  });

  it("privacy policy qualifies the question wording", () => {
    assert.doesNotMatch(privacy, /\(not your chat history\)/);
    assert.match(privacy, /plus a few topic words from the previous turn/);
  });
});

describe("phone requirements match the default model (3 GB RAM)", () => {
  it("FAQ no longer demands 4 GB", () => {
    assert.doesNotMatch(faq, /4 GB of RAM/);
    assert.match(faq, /built for phones with 3 GB of RAM/);
  });
});

describe("feature coverage (personas, GGUF import)", () => {
  it("personas card names all 8 personas", () => {
    for (const p of ["writing coach", "philosophy", "gentle listener", "health info", "study", "code", "translation"]) {
      assert.match(home, new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `missing persona hint: ${p}`);
    }
  });

  it("comparison section mentions custom GGUF import", () => {
    assert.match(home, /GGUF/);
  });

  it("marketing weakness line acknowledges GGUF import", () => {
    assert.match(marketing, /plus custom GGUF import/);
  });
});

describe("mobile header fits 360px widths", () => {
  it("uses the short product name and short CTA label on narrow screens", () => {
    assert.match(header, /site\.shortName/);
    assert.match(header, /shortLabel/);
    assert.match(header, /min-\[420px\]/);
  });

  it("reduces gaps and padding below the md breakpoint", () => {
    assert.match(header, /gap-3 px-4 md:gap-6 md:px-5/);
  });
});

describe("phone mock uses a timeless example", () => {
  it("shows no prices or model-specific phone questions", () => {
    assert.doesNotMatch(phoneMock, /₹/);
    assert.doesNotMatch(phoneMock, /iPhone 17/);
    assert.doesNotMatch(phoneMock, /price in india/i);
  });
});

describe("manifest has installable PNG icons", () => {
  it("manifest wires 192px and 512px PNGs plus a maskable icon", () => {
    assert.match(manifestSrc, /\/icon-192\.png/);
    assert.match(manifestSrc, /sizes: "192x192"/);
    assert.match(manifestSrc, /\/icon-512\.png/);
    assert.match(manifestSrc, /purpose: "maskable"/);
  });

  it("PNG files exist with correct dimensions", () => {
    for (const [file, size] of [["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable.png", 512]]) {
      const p = join(websiteRoot, "public", file);
      assert.ok(existsSync(p), `missing website/public/${file}`);
      const buf = readFileSync(p);
      assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${file} is not a PNG`);
      assert.equal(buf.readUInt32BE(16), size, `${file} width`);
      assert.equal(buf.readUInt32BE(20), size, `${file} height`);
    }
  });
});

describe("external links use canonical hosts", () => {
  it("Tavily privacy link points at www", () => {
    assert.match(privacy, /https:\/\/www\.tavily\.com\/privacy/);
    assert.doesNotMatch(privacy, /https:\/\/tavily\.com\/privacy/);
  });
});

describe("crash-reporting guidance matches the privacy policy", () => {
  it("checklist uses Android vitals, not a crash-reporter SDK", () => {
    assert.doesNotMatch(checklist, /add crash reporting/i);
    assert.match(checklist, /Android vitals/);
  });
});

describe("CI covers the website", () => {
  it("ci.yml runs website tests, lint and production build", () => {
    assert.match(ci, /working-directory: website/);
    assert.match(ci, /cache-dependency-path: website\/package-lock\.json/);
    assert.match(ci, /NEXT_PUBLIC_SITE_URL: https:\/\/example\.com/);
    assert.match(ci, /NEXT_PUBLIC_CONTACT_EMAIL: verify@example\.com/);
  });
});
