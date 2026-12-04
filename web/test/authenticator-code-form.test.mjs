import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { readAuthenticatorCode } from "../src/authenticator-code-form.ts";

function fields(name, value) {
  const form = new FormData();
  form.append(name, value);
  return form;
}

test("independent authenticator forms submit only their own code, preserving leading zeroes", () => {
  const enrollment = fields("authenticatorCode", "013579");
  const ownerVerification = fields("authenticatorCode", "024680");
  assert.equal(readAuthenticatorCode(enrollment), "013579");
  assert.equal(readAuthenticatorCode(ownerVerification), "024680");
  enrollment.set("authenticatorCode", "035791");
  assert.equal(readAuthenticatorCode(enrollment), "035791");
  assert.equal(readAuthenticatorCode(ownerVerification), "024680");
});

test("an absent, blank, file or ambiguous authenticator field is not submitted", () => {
  assert.equal(readAuthenticatorCode(fields("anotherField", "013579")), null);
  assert.equal(readAuthenticatorCode(fields("authenticatorCode", "")), null);
  assert.equal(readAuthenticatorCode(fields("authenticatorCode", new Blob(["sample"]))), null);
  const ambiguous = fields("authenticatorCode", "013579");
  ambiguous.append("authenticatorCode", "024680");
  assert.equal(readAuthenticatorCode(ambiguous), null);
});

test("the actual reference page binds each authenticator handler to its own form", () => {
  const input = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const source = ts.createSourceFile("App.tsx", input, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const handlers = new Map();
  const forms = new Map();
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name) handlers.set(node.name.text, node);
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "form") {
      const onSubmit = node.openingElement.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText(source) === "onSubmit");
      const handler = onSubmit?.initializer?.expression?.getText(source);
      if (handler) forms.set(handler, node);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);

  for (const name of ["verifyMfa", "confirmMfa", "verifyOwnerStepUp"]) {
    const form = forms.get(name);
    assert.ok(form, name);
    assert.match(form.getText(source), /<AuthenticatorCodeInput\b/, name);
    assert.match(form.openingElement.getText(source), /\bkey=.*session\.user\.id.*connectedAccountKey/, name);
    assert.match(handlers.get(name).body.getText(source), /form\s*=\s*e\.currentTarget,\s*code\s*=\s*readAuthenticatorCode\(new FormData\(form\)\)/, name);
    assert.match(handlers.get(name).body.getText(source), /verifyTotp[\s\S]*if\s*\(error\)\s*throw Error\(error\.message\);[\s\S]*form\.reset\(\)/, name);
  }
  const control = handlers.get("AuthenticatorCodeInput").getText(source);
  assert.match(control, /name="authenticatorCode"/);
  assert.match(control, /inputMode="numeric"/);
  assert.match(control, /autoComplete="one-time-code"/);
  assert.doesNotMatch(control, /\bvalue=/);
});
