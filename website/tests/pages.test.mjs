import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const release = JSON.parse(await readFile("src/lib/release.json", "utf8"));
const local = await access(`public/downloads/${release.filename}`).then(() => true, () => false);
const download = local
  ? new URL(`/downloads/${release.filename}`, process.env.NEXT_PUBLIC_SITE_URL || "https://example.com").pathname
  : `https://github.com/pmdnawaz1/atomic-live-chat/releases/download/v${release.version}/${release.filename}`;

for (const page of ["index", "features", "compare", "download", "faq", "privacy"]) {
  test(page, async () => {
    const html = await readFile(`.next/server/app/${page}.html`, "utf8");
    assert.ok(html.includes("Atomic Live Chat"));
    assert.ok(!/Personal Smart AI|Verified Installs|Active Android Installs/.test(html));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(new URL(canonical).pathname, page === "index" ? "/" : `/${page}/`);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(hrefs.some((link) => local ? link.endsWith(download) : link === download));
    if (page === "download" || page === "index") {
      assert.ok(html.includes('aria-label="Scan QR code'));
      assert.ok(html.includes(release.sha256));
      assert.equal(html.includes("Sign in to GitHub"), !local);
    }
  });
}

test("header, footer and install icons use the README shield", async () => {
  const source = await readFile("src/app/icon.svg");
  assert.deepEqual(await readFile(".next/server/app/icon.svg.body"), source);
  const page = await readFile(".next/server/app/index.html", "utf8");
  for (const tag of ["header", "footer"]) {
    const region = page.split(`<${tag}`)[1].split(`</${tag}>`)[0];
    assert.match(region, /<img [^>]*src="\/icon\.svg"/);
  }
  const manifest = JSON.parse(await readFile(".next/server/app/manifest.webmanifest.body", "utf8"));
  for (const icon of manifest.icons) {
    if (icon.src !== "/icon.svg") await access(`public${icon.src}`);
  }
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
});
