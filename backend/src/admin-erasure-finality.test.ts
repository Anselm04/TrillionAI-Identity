import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ErasureApproval } from "./admin-erasure-approval.js";
import { verifyAdministrativeFinality } from "./admin-erasure-finality.js";

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const now = Date.parse("2026-12-06T07:00:00Z");
const time = (offset: number) => new Date(now + offset).toISOString();
const operationId = "cb100000-0000-4000-8000-000000000001";
const subjectId = "cb100000-0000-4000-8000-000000000002";
const requesterId = "cb100000-0000-4000-8000-000000000003";

function fixture(sharedKey = false, at = now) {
  const time = (offset: number) => new Date(at + offset).toISOString();
  const keys = [generateKeyPairSync("ed25519"), generateKeyPairSync("ed25519")];
  if (sharedKey) keys[1] = keys[0]!;
  const systems = [{ system: "example-product", kind: "product" }, { system: "example-billing", kind: "billing" }];
  const trust = Buffer.from(JSON.stringify(systems.map((s, n) => ({
    ...s, issuer: `https://${s.system}.example`,
    publicKeyPem: keys[n]!.publicKey.export({ type: "spki", format: "pem" }).toString(),
  }))));
  const plan = JSON.stringify({ version: 1, operationId, subjectId, systems });
  const approval: ErasureApproval = {
    version: 1, purpose: "administrative-erasure", issuer: "https://auth.example/auth/v1",
    operationId, subjectId, requesterId, approvalId: "cb100000-0000-4000-8000-000000000004",
    cleanupPlanSha256: hash(plan), issuedAt: time(-120_000), expiresAt: time(60_000),
  };
  const make = (n: number, changes: Record<string, unknown> = {}) => {
    const body = JSON.stringify({
      version: 1, purpose: "admin-erasure-finality", ...systems[n],
      issuer: `https://${systems[n]!.system}.example`, operationId, subjectId,
      cleanupPlanSha256: approval.cleanupPlanSha256, cleanupComplete: true,
      issuedAt: time(-1000), expiresAt: time(45_000), frozenUntil: time(60_000), ...changes,
    });
    return { body, signature: sign(null, Buffer.from(body), keys[n]!.privateKey).toString("hex") };
  };
  const check = (receipts = [make(0), make(1)], selected = plan, checkedTrust = trust, trustedHash = hash(trust)) =>
    verifyAdministrativeFinality(approval, checkedTrust, trustedHash, Buffer.from(JSON.stringify({ plan: selected, receipts })), now);
  return { systems, approval, trust, make, check, bundle: JSON.stringify({ plan, receipts: [make(0), make(1)] }) };
}

describe("administrative erasure finality receipts", () => {
  it("validates every distinct product and billing signature, with a bounded validity result", () => {
    expect(fixture().check()).toEqual({ verifiedReceipts: 2, validUntil: time(45_000) });
  });
  it("rejects missing and duplicate receipts", () => {
    const f = fixture();
    expect(() => f.check([f.make(0)])).toThrow(/every required system/);
    expect(() => f.check([f.make(0), f.make(0)])).toThrow(/approved scope/);
  });
  it("rejects a smaller plan even when an approval signs the smaller plan", () => {
    const f = fixture();
    const plan = JSON.stringify({ version: 1, operationId, subjectId, systems: [f.systems[1]] });
    f.approval.cleanupPlanSha256 = hash(plan);
    expect(() => f.check([f.make(1)], plan)).toThrow(/required system/);
  });
  it("rejects tampering, a changed trust list, and reuse of the same signing key", () => {
    const f = fixture(), one = f.make(1);
    expect(() => f.check([f.make(0), { ...one, body: one.body + " " }])).toThrow(/signature/);
    expect(() => f.check(undefined, undefined, Buffer.concat([f.trust, Buffer.from(" ")]))).toThrow(/envelope/);
    expect(() => fixture(true).check()).toThrow(/distinct signing keys/);
  });
  it("rejects properly signed evidence with wrong scope, expiry or insufficient freeze", () => {
    const f = fixture();
    for (const change of [{ subjectId: requesterId }, { operationId: requesterId }, { issuer: "https://elsewhere.example" },
      { cleanupPlanSha256: hash("different") }, { expiresAt: time(0) }, { issuedAt: time(1) }, { frozenUntil: time(59_000) }]) {
      expect(() => f.check([f.make(0), f.make(1, change)])).toThrow();
    }
  });
});

it("runs the existing operator command without database access and reports no deletion", () => {
  const f = fixture(false, Date.now()), k = generateKeyPairSync("ed25519");
  const folder = mkdtempSync(join(tmpdir(), "identity-finality-"));
  const save = (name: string, bytes: string | Buffer) => {
    const path = join(folder, name);
    writeFileSync(path, bytes);
    return path;
  };
  try {
    const approval = Buffer.from(JSON.stringify(f.approval));
    const publicKeyPem = k.publicKey.export({ type: "spki", format: "pem" }).toString();
    const { operationId, subjectId, requesterId, cleanupPlanSha256 } = f.approval;
    const out = execFileSync(process.execPath, ["--import", "tsx", "scripts/import-admin-erasure-approval.ts",
      "--verify-finality", save("authority.json", JSON.stringify({ issuer: f.approval.issuer, publicKeyPem })),
      save("expected.json", JSON.stringify({ operationId, subjectId, requesterId, cleanupPlanSha256 })),
      save("packet.json", approval), save("signature", sign(null, approval, k.privateKey)),
      save("systems.json", f.trust), save("evidence.json", f.bundle),
    ], { encoding: "utf8", timeout: 5000, env: { ...process.env, IDENTITY_ERASURE_DATABASE_URL: "",
      IDENTITY_ERASURE_ISSUER: f.approval.issuer, IDENTITY_ERASURE_PUBLIC_KEY_SHA256: hash(publicKeyPem),
      IDENTITY_ERASURE_FINALITY_TRUST_SHA256: hash(f.trust) } });
    expect(JSON.parse(out)).toEqual({
      verifiedReceipts: 2, validUntil: JSON.parse(JSON.parse(f.bundle).receipts[0].body).expiresAt,
      bundleSha256: hash(f.bundle), localReadyChecked: false, deleted: false,
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
