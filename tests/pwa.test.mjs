import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("PWA manifest standalone with icons", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, ".");
  assert.equal(m.scope, ".");
  const sizes = m.icons.map((i) => i.sizes + ":" + i.purpose);
  assert.ok(sizes.includes("192x192:any"));
  assert.ok(sizes.includes("512x512:any"));
  assert.ok(sizes.includes("512x512:maskable"));
  for (const icon of ["icon-192.png", "icon-512.png", "maskable-512.png",
    "favicon.ico", "favicon-32.png", "apple-touch-icon.png"]) {
    assert.ok(existsSync(new URL(icon, root)), icon);
  }
});

test("versioned assets + service worker precache match", () => {
  const html = read("index.html");
  const versions = [...html.matchAll(/\?v=([0-9a-z-]+)/g)].map((m) => m[1]);
  assert.ok(versions.length >= 4);
  assert.ok(versions.every((v) => v === versions[0]));
  const sw = read("sw.js");
  assert.ok(sw.includes(versions[0]));
  assert.ok(sw.includes("caches.open"));
  assert.ok(existsSync(new URL(".nojekyll", root)));
});

test("install instructions + pointer input wiring", () => {
  const html = read("index.html");
  assert.ok(html.includes("Install on your phone"));
  assert.ok(html.includes("Add to Home Screen"));
  const app = read("src/app.js");
  assert.ok(app.includes("pointerdown"));
  assert.ok(!app.includes("touchstart"));
  const css = read("src/styles/app.css");
  assert.ok(css.includes("@media (hover: hover) and (pointer: fine)"));
  assert.ok(css.includes("overflow-x: hidden"));
});
