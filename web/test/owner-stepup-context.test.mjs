import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const path = new URL("../src/App.tsx", import.meta.url);
const source = ts.createSourceFile("App.tsx", readFileSync(path, "utf8"),
  ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
let ownerHandler;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "verifyOwnerStepUp") {
    ownerHandler = node.getText(source);
  }
  ts.forEachChild(node, visit);
}
visit(source);
assert.ok(ownerHandler, "the reference page has an owner step-up handler");
const compiledHandler = ts.transpileModule(ownerHandler,
  { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;

function pending() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function fixture() {
  const calls = [], messages = [];
  const confirm = pending(), server = pending(), pingStarted = pending();
  const session = { label: "synthetic starting session" };
  let current = true, resets = 0;
  const form = { reset() { resets++; } };
  const mocks = {
    readAuthenticatorCode(data) { assert.equal(data.form, form); return "012345"; },
    FormData: class { constructor(form) { this.form = form; } },
    session,
    async submit(work) { await work(() => current); },
    factor: "synthetic factor",
    embeddedAuth: { mfa: { verifyTotp(factor, code) {
      calls.push(["factor", factor, code]);
      return confirm.promise;
    } } },
    async api(...args) { calls.push(args); pingStarted.resolve(); return server.promise; },
    setMessage(value) { messages.push(value); },
  };
  // Exercise the actual page handler with no mounted app, network, token or provider.
  const handler = new Function(...Object.keys(mocks), compiledHandler + "\nreturn verifyOwnerStepUp;")(...Object.values(mocks));
  const run = () => handler({ preventDefault() {}, currentTarget: form });
  return { run, confirm, server, pingStarted, session, calls, messages, resets: () => resets,
    invalidate: () => { current = false; } };
}

test("owner step-up checks the server for the starting session", async () => {
  const f = fixture();
  f.confirm.resolve({ error: null });
  f.server.resolve({ ok: true, status: 200, data: { ok: true } });
  await f.run();
  assert.deepEqual(f.calls, [["factor", "synthetic factor", "012345"], ["/owner/ping", "GET", undefined, f.session]]);
  assert.equal(f.resets(), 1);
  assert.equal(f.messages.length, 1);
});

test("owner step-up cannot publish a success after the form's login context changes", async () => {
  const f = fixture();
  f.confirm.resolve({ error: null });
  const work = f.run();
  await f.pingStarted.promise;
  f.invalidate();
  f.server.resolve({ ok: true, status: 200, data: { ok: true } });
  await work;
  assert.deepEqual(f.messages, []);
});

test("owner step-up stops before a server check if its context ends during provider verification", async () => {
  const f = fixture();
  f.server.resolve({ ok: true, status: 200, data: { ok: true } });
  const work = f.run();
  f.invalidate();
  f.confirm.resolve({ error: null });
  await work;
  assert.deepEqual(f.calls, [["factor", "synthetic factor", "012345"]]);
  assert.equal(f.resets(), 0);
  assert.deepEqual(f.messages, []);
});

test("owner step-up cannot report success without an explicit server confirmation", async () => {
  const f = fixture();
  f.confirm.resolve({ error: null });
  f.server.resolve({ ok: true, status: 200, data: {} });
  await assert.rejects(f.run(), /not confirmed/);
  assert.deepEqual(f.messages, []);
});

test("pending, partial or ambiguous owner receipts never report confirmation", async () => {
  for (const receipt of [
    { ok: true, status: 202, data: { ok: true } },
    { ok: true, status: 206, data: { ok: true } },
    { ok: true, status: 200, data: { ok: true, pending: true } },
  ]) {
    const f = fixture();
    f.confirm.resolve({ error: null });
    f.server.resolve(receipt);
    await assert.rejects(f.run(), /not confirmed/);
    assert.deepEqual(f.messages, []);
  }
});
