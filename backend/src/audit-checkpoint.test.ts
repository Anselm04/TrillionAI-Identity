import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { expect, it } from "vitest";
import { verifyAuditCheckpoint } from "./audit-checkpoint.js";

const key = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
const issuer = "https://identity.example/auth/v1";
const pem = key.publicKey.export({ type: "spki", format: "pem" }).toString();
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const json = (value: unknown) => Buffer.from(JSON.stringify(value));
const events = json([{ id: "9007199254740994", action: "login" },
  { id: "9007199254740998", action: "logout" }]);
const anchor = { checkpointSha256: "f".repeat(64), lastEventId: "9007199254740992" };
const trust = { issuer, publicKeyPem: pem, anchor };
const payload = [
  "trillionai.identity.audit-checkpoint.v1", issuer, anchor.checkpointSha256,
  anchor.lastEventId, "9007199254740998", 2, digest(events),
];
const signed = (values: unknown = payload, signer = key.privateKey) => {
  const checkpoint = json(values);
  return { checkpoint, signature: sign(null,checkpoint,signer) };
};

it("verifies sealed export bytes and advances the independently retained checkpoint", () => {
  const { checkpoint, signature } = signed();
  expect(verifyAuditCheckpoint(checkpoint, signature, events, trust)).toEqual({
    checkpointSha256: digest(checkpoint), lastEventId: "9007199254740998", eventCount: 2,
  });
});

it("rejects changed, removed or appended events against intact signed metadata", () => {
  const { checkpoint, signature } = signed();
  for (const actual of [json([{ id: "9007199254740994", action: "login" }]),
    Buffer.concat([events, Buffer.from(" ")]),
    json([{ id: "9007199254740994", action: "login" }, { id: "9007199254740998", action: "password_changed" }]),
  ]) expect(() => verifyAuditCheckpoint(checkpoint, signature, actual, trust)).toThrow(/digest/);
});

it("rejects an untrusted signer, changes to the manifest, or another issuer", () => {
  const foreign = signed(payload, other.privateKey);
  expect(() => verifyAuditCheckpoint(foreign.checkpoint, foreign.signature, events, trust)).toThrow(/signature/);
  const { checkpoint, signature } = signed();
  expect(() => verifyAuditCheckpoint(Buffer.concat([checkpoint, Buffer.from(" ")]), signature, events, trust)).toThrow();
  expect(() => verifyAuditCheckpoint(checkpoint, signature, events, { ...trust, issuer: "https://other.example/auth/v1" })).toThrow(/issuer/);
});

it("rejects a rewind, a wrong predecessor digest, and an implicit genesis", () => {
  const { checkpoint, signature } = signed();
  for (const next of [
    { ...anchor, lastEventId: "0" }, { ...anchor, checkpointSha256: "a".repeat(64) }, null,
  ]) expect(() => verifyAuditCheckpoint(checkpoint, signature, events, { ...trust, anchor: next }))
    .toThrow(/predecessor/);
});

it("rejects duplicate, reordered, nonstring, or overlapping event IDs even when signed", () => {
  for (const ids of [
    ["9007199254740998","9007199254740994"], ["9007199254740998","9007199254740998"],
    [9007199254740992,"9007199254740998"], [anchor.lastEventId,"9007199254740998"],
  ]) {
    const invalid = json(ids.map(id => ({ id, action: "login" })));
    const { checkpoint, signature } = signed([...payload.slice(0,6), digest(invalid)]);
    expect(() => verifyAuditCheckpoint(checkpoint, signature, invalid, trust)).toThrow();
  }
});

it("requires the signed count and last ID to match the export", () => {
  for (const values of [
    [...payload.slice(0,5), 3, payload[6]],
    [...payload.slice(0,4), "9007199254740999", ...payload.slice(5)],
  ]) {
    const { checkpoint, signature } = signed(values);
    expect(() => verifyAuditCheckpoint(checkpoint, signature, events, trust)).toThrow(/boundary/);
  }
});

it("allows genesis only when deliberately supplied as trust", () => {
  const { checkpoint, signature } = signed([payload[0], issuer, null, "0", ...payload.slice(4)]);
  expect(verifyAuditCheckpoint(checkpoint, signature, events, { ...trust, anchor: null }).eventCount).toBe(2);
  expect(() => verifyAuditCheckpoint(checkpoint, signature, events, trust)).toThrow(/predecessor/);
});

it("verifies archived artifacts offline and never prints event payloads", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "identity-audit-checkpoint-"));
  try {
    const paths = ["trusted.json", "checkpoint.json", "signature.bin", "events.json"]
      .map(path => join(temporary, path));
    const { checkpoint, signature } = signed();
    await Promise.all([json(trust), checkpoint, signature, events]
      .map((value, index) => writeFile(paths[index]!, value)));
    const run = promisify(execFile);
    const args = ["--import", "tsx", "scripts/verify-audit-checkpoint.ts", ...paths];
    const options = { env: { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } };
    const result = await run(process.execPath, args, options);
    expect(JSON.parse(result.stdout)).toEqual({
      checkpointSha256: digest(checkpoint), lastEventId: "9007199254740998", eventCount: 2,
    });
    await writeFile(paths[3]!, Buffer.from("[]"));
    await expect(run(process.execPath, args, options)).rejects.toMatchObject({
      code: 1, stdout: "", stderr: "Audit checkpoint verification failed.\n",
    });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
