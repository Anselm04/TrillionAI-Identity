import assert from "node:assert/strict";
import test from "node:test";
import { resolveBrowserSessionPolicy, setBrowserSessionPreference } from "../src/browser-session-policy.ts";
const project = "sb-test-auth-token";
function makeStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
}

test("unchanged default uses the existing project session; a tab choice stays isolated across reload", () => {
  const first = makeStorage(), second = makeStorage();
  assert.deepEqual(resolveBrowserSessionPolicy(project, () => first),
    { mode: "shared", storageKey: project, persistSession: true });
  setBrowserSessionPreference(project, first, false, () => "11111111-1111-1111-1111-111111111111");
  setBrowserSessionPreference(project, second, false, () => "22222222-2222-2222-2222-222222222222");
  const a = resolveBrowserSessionPolicy(project, () => first);
  const b = resolveBrowserSessionPolicy(project, () => second);
  assert.equal(a.mode, "tab");
  assert.equal(a.storage, first);
  assert.equal(resolveBrowserSessionPolicy(project, () => first).storageKey, a.storageKey);
  assert.notEqual(a.storageKey, project);
  assert.notEqual(a.storageKey, b.storageKey);
  assert.equal(resolveBrowserSessionPolicy("other-project", () => first).mode, "shared");
  setBrowserSessionPreference(project, first, true);
  assert.equal(resolveBrowserSessionPolicy(project, () => first).storageKey, project);
  assert.equal(resolveBrowserSessionPolicy(project, () => second).storageKey, b.storageKey);
});

test("blocked or corrupted preference storage uses no persistent browser session", () => {
  const storage = makeStorage();
  const blocked = resolveBrowserSessionPolicy(project, () => { throw Error("blocked"); });
  assert.equal(blocked.persistSession, false);
  storage.setItem(project + ":session-preference", "unexpected");
  assert.equal(resolveBrowserSessionPolicy(project, () => storage).mode, "memory");
});
