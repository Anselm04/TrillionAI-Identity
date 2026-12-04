import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));

function luminance(hex) {
  const digits = hex.slice(1);
  const expanded = digits.length === 3 ? [...digits].map(n => n + n).join("") : digits;
  const channels = expanded.match(/../g).map(pair => {
    const channel = Number.parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(color, surface) {
  const ratios = [luminance(color), luminance(surface)].sort((a, b) => a - b);
  return (ratios[1] + 0.05) / (ratios[0] + 0.05);
}

test("the production web controls have a contrasting keyboard focus outline", async () => {
  const result = await build({ root, logLevel: "silent", build: { write: false } });
  const bundles = Array.isArray(result) ? result : [result];
  const styles = bundles.flatMap(bundle => bundle.output)
    .filter(asset => asset.type === "asset" && asset.fileName.endsWith(".css"))
    .map(asset => String(asset.source)).join("\n");
  const rules = [...styles.matchAll(/([^{}]+)\{([^{}]+)\}/g)];
  const combined = rules.find(([, selector]) =>
    selector.trim() === ":is(a[href],button,input,select,textarea,summary):focus-visible");
  const legacy = rules.find(([, selector]) => selector.trim() === "button:focus-visible,input:focus-visible");
  const rule = combined ?? legacy;
  assert.ok(rule, "the shipped stylesheet contains a focus outline");

  const color = /(?:^|;)outline:3px solid\s+(#[\da-f]{3,6})(?:;|$)/i.exec(rule[2])?.[1];
  assert.ok(color, "the outline is solid and at least three CSS pixels wide");
  for (const surface of ["#fff", "#f5f7fa", "#f1f4f9"]) {
    assert.ok(contrast(color, surface) >= 3, `keyboard outline must contrast with ${surface}`);
  }
  assert.ok(combined, "links, buttons and form controls must share the keyboard indicator");
  assert.match(rule[2], /(?:^|;)outline-offset:2px(?:;|$)/, "the ring is drawn on the surrounding surface");
});
