import { execFile, spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { prepareAuditCheckpoint, verifyAuditCheckpoint } from "./audit-checkpoint.js";
import { verifyAuditArchive } from "./audit-archive.js";

const issuer = "https://identity.example/auth/v1";
const pair = generateKeyPairSync("ed25519");
const trust = {
  issuer, publicKeyPem: pair.publicKey.export({ type: "spki", format: "pem" }).toString(), anchor: null,
};
const json = (data: unknown) => Buffer.from(JSON.stringify(data));
const restricted = "private-audit-payload";
function page(ids: string[], historicalTrust: Parameters<typeof prepareAuditCheckpoint>[1] = trust) {
  const events = json(ids.map(id => ({ id, action: "login", private: restricted })));
  const checkpoint = prepareAuditCheckpoint(events, historicalTrust);
  const signature = sign(null, checkpoint, pair.privateKey);
  return { events, checkpoint, signature, next: verifyAuditCheckpoint(checkpoint, signature, events, historicalTrust) };
}
function archive() {
  const first = page(["9007199254740993", "9007199254740996"]);
  const second = page(["9007199254741000"], {
    ...trust, anchor: { checkpointSha256: first.next.checkpointSha256, lastEventId: first.next.lastEventId },
  });
  const target = {
    issuer, pageCount: 2,
    terminal: { checkpointSha256: second.next.checkpointSha256, lastEventId: second.next.lastEventId },
  };
  return { first, second, target };
}

it("prepares exact bytes for a separate signer without including private event fields", () => {
  const { first } = archive();
  expect(first.checkpoint.includes(restricted)).toBe(false);
  expect(JSON.parse(first.checkpoint.toString()).slice(0, 6))
    .toEqual(["trillionai.identity.audit-checkpoint.v1", issuer, null, "0", "9007199254740996", 2]);
  expect(first.next.eventCount).toBe(2);
});

it("refuses empty, reordered, duplicate, overlapping and malformed pages before signing", () => {
  const first = page(["3"]);
  const nextTrust = { ...trust, anchor: { checkpointSha256: first.next.checkpointSha256, lastEventId: "3" } };
  for (const ids of [[], ["4", "4"], ["5", "4"], ["3", "4"], [4], ["9223372036854775808"]]) {
    expect(() => prepareAuditCheckpoint(json(ids.map(id => ({ id, action: "login" }))), nextTrust)).toThrow();
  }
  expect(() => prepareAuditCheckpoint(Buffer.from([0xff]), nextTrust)).toThrow();
  expect(() => prepareAuditCheckpoint(json([{ id: "4", action: "login" }]),
    { ...nextTrust, publicKeyPem: "not a valid key" })).toThrow();
  const privateKeyPem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  expect(() => prepareAuditCheckpoint(json([{ id: "4", action: "login" }]),
    { ...nextTrust, publicKeyPem: privateKeyPem })).toThrow(/public key/);
});

it("verifies every archive page exactly once, in order, anchored to a retained terminal", async () => {
  const { first, second, target } = archive();
  const pages = [first, second];
  const indices: number[] = [];
  const verified = await verifyAuditArchive(trust, target, async index => {
    indices.push(index);
    return pages[index - 1]!;
  });
  expect(indices).toEqual([1, 2]);
  expect(verified).toEqual({ ...target.terminal, pageCount: 2, eventCount: 3 });
});

it("rejects truncated, missing, reordered, replayed and altered pages", async () => {
  const { first, second, target } = archive();
  await expect(verifyAuditArchive(trust, { ...target, pageCount: 1 }, async () => first)).rejects.toThrow();
  for (const pages of [
    [second, first], [first, first],
    [first, { ...second, events: Buffer.concat([second.events, Buffer.from(" ")]) }],
  ]) await expect(verifyAuditArchive(trust, target, async i => pages[i - 1]!)).rejects.toThrow();
  await expect(verifyAuditArchive(trust, target, async i => {
    if (i === 2) throw Error("missing archive page");
    return first;
  })).rejects.toThrow();
  await expect(verifyAuditArchive(trust, { ...target, terminal: {
    checkpointSha256: second.next.checkpointSha256, lastEventId: "9007199254741001",
  } }, async i => [first, second][i - 1]!)).rejects.toThrow();
});

it("refuses invalid bindings and archive sizes before asking to read any pages", async () => {
  const { target } = archive();
  for (const invalid of [{ ...target, issuer: "https://another.example/auth/v1" },
    { ...target, pageCount: 0 }, { ...target, pageCount: 65 }]) {
    let loads = 0;
    await expect(verifyAuditArchive(trust, invalid, async () => {
      loads += 1;
      throw Error("must not load");
    })).rejects.toThrow();
    expect(loads).toBe(0);
  }
});

it("runs preparation and restore tools offline without printing private event fields", async () => {
  const dir = await mkdtemp(join(tmpdir(), "identity-audit-archive-"));
  try {
    const start = join(dir, "start.json"), end = join(dir, "end.json");
    const { first, second, target } = archive();
    await Promise.all([writeFile(start, json(trust)), writeFile(end, json(target))]);
    const pages = [first, second];
    for (const [index, bundle] of pages.entries()) {
      const slot = join(dir, String(index + 1).padStart(3, "0"));
      await mkdir(slot);
      await Promise.all([
        writeFile(join(slot, "checkpoint.json"), bundle.checkpoint),
        writeFile(join(slot, "signature.bin"), bundle.signature),
        writeFile(join(slot, "events.json"), bundle.events),
      ]);
    }
    const run = promisify(execFile);
    const env = { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" };
    const prep = await run(process.execPath,
      ["--import", "tsx", "scripts/prepare-audit-checkpoint.ts", start, join(dir, "001", "events.json")], { env });
    expect(Buffer.from(prep.stdout)).toEqual(first.checkpoint);
    const args = ["--import", "tsx", "scripts/verify-audit-archive.ts", start, end, dir];
    const good = await run(process.execPath, args, { env });
    expect(JSON.parse(good.stdout)).toMatchObject({ pageCount: 2, eventCount: 3 });
    expect(good.stdout).not.toContain(restricted);
    await rm(join(dir, "002"), { recursive: true });
    const bad = spawnSync(process.execPath, args, { env, encoding: "utf8" });
    expect(bad).toMatchObject({ status: 1, stdout: "", stderr: "Audit archive verification failed.\n" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
