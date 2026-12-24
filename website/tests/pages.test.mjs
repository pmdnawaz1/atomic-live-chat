import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

for (const page of ["index", "features", "compare", "download", "faq", "privacy"]) {
  test(page, async () => {
    const html = await readFile(`.next/server/app/${page}.html`, "utf8");
    assert.ok(html.includes("Atomic Live Chat"));
    assert.ok(!/Personal Smart AI|Verified Installs|Active Android Installs/.test(html));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(new URL(canonical).pathname, page === "index" ? "/" : `/${page}/`);
    if (page === "download") {
      const store = html.includes('href="https://play.google.com/');
      assert.equal(html.includes('aria-label="Scan QR code'), store);
      if (!store) assert.ok(html.includes("Request beta access"));
    }
  });
}
