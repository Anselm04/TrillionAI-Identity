import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reconcileProviderAudit } from "./provider-audit-evidence.js";

// Each command must finish on its own. A killed, timed-out or failed-to-start
// child is an infrastructure failure, not an expected nonzero audit result.
function runAuditCli(args: string[]) {
  return new Promise<{ status: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(process.execPath, args, {
      encoding: "utf8",
      timeout: 8_000,
      maxBuffer: 64 * 1024,
    }, (error, stdout, stderr) => {
      if (!error) {
        resolve({ status: 0, stdout, stderr });
      } else if (!error.killed && !error.signal && typeof error.code === "number") {
        resolve({ status: error.code, stdout, stderr });
      } else {
        reject(error);
      }
    });
  });
}

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const vectors = [
  ["verified_email_signup", "email_confirmed", "user_signedup"],
  ["password_login", "session_issued", "login"],
  ["password_update", "password_changed", "user_updated_password"],
  ["recovery_requested", "request_observed", "user_recovery_requested"],
  ["totp_enrollment", "pending_factor_created", "factor_in_progress"],
  ["totp_verification", "aal2_observed", "verification_attempted"],
  ["logout", "session_revoked", "logout"],
];
function fixture() {
  const trust = { issuer: "https://example.test/auth/v1", runId: id(60), evidenceMode: "synthetic" };
  const start = 1796250000000;
  const observed = {
    ...trust, version: 1,
    cases: vectors.map(([scenario, outcome], i) => ({
      scenario, outcome, actorId: id(i + 1), fromMs: start, toMs: start + 30_000,
    })),
  };
  const exported = {
    ...trust, version: 1, source: "provider_database_projection",
    rows: vectors.map(([, , action], i) => ({
      id: id(i + 100), actorId: id(i + 1), createdMs: start + 500, action,
    })),
  };
  return { trust, observed, exported };
}

describe("offline provider audit correlation", () => {
  it("matches seven individually observed outcomes without returning private identifiers", () => {
    const { trust, observed, exported } = fixture();
    const result = reconcileProviderAudit(trust, observed, exported);
    expect(result.matched).toBe(true);
    expect(result.cases.map(row => row.status)).toEqual(vectors.map(() => "matched"));
    expect(result.evidenceMode).toBe("synthetic");
    expect(JSON.stringify(result)).not.toMatch(/10000000|example\.test|179625/);
  });
  it("does not treat a generic login as a recovery request, or an MFA log as AAL2", () => {
    const { trust, observed, exported } = fixture();
    exported.rows[3]!.action = "login";
    observed.cases[5]!.outcome = "attempt_only";
    const result = reconcileProviderAudit(trust, observed, exported);
    expect(result).toMatchObject({ matched: false, cases: expect.arrayContaining([
      { scenario: "recovery_requested", status: "missing_event" },
      { scenario: "totp_verification", status: "missing_observed_outcome" },
    ]) });
  });
  it("rejects ambiguity, out-of-window evidence and the wrong actor", () => {
    const { trust, observed, exported } = fixture();
    exported.rows.push({ ...exported.rows[0]!, id: id(900) });
    exported.rows[1]!.createdMs = observed.cases[1]!.toMs;
    exported.rows[2]!.actorId = id(900);
    const result = reconcileProviderAudit(trust, observed, exported);
    expect(result.cases.slice(0, 3).map(row => row.status)).toEqual(["ambiguous_event", "missing_event", "missing_event"]);
  });
  it("binds the exact run, issuer, evidence class and database projection", () => {
    const { trust, observed, exported } = fixture();
    for (const bad of [
      { issuer: "https://another.test/auth/v1" }, { runId: id(61) },
      { evidenceMode: "configured_test" }, { source: "external_request_log" },
    ]) expect(() => reconcileProviderAudit(trust, observed, { ...exported, ...bad })).toThrow();
    expect(() => reconcileProviderAudit({ ...trust, issuer: "https://example.test/auth/v1?x=1" }, observed, exported)).toThrow();
  });
  it("rejects duplicate rows and cases, reused actors, and unbounded windows", () => {
    const { trust, observed, exported } = fixture();
    expect(() => reconcileProviderAudit(trust, observed, { ...exported, rows: [...exported.rows, exported.rows[0]] })).toThrow();
    for (const extra of [
      { scenario: observed.cases[1]!.scenario }, { actorId: observed.cases[1]!.actorId },
      { toMs: observed.cases[0]!.fromMs + 600_001 },
    ]) {
      const cases = [{ ...observed.cases[0], ...extra }, ...observed.cases.slice(1)];
      expect(() => reconcileProviderAudit(trust, { ...observed, cases }, exported)).toThrow();
    }
    expect(() => reconcileProviderAudit(trust, { ...observed, cases: observed.cases.slice(1) }, exported)).toThrow();
  });
  it("accepts only a minimal projection, never permissive raw logs", () => {
    const { trust, observed, exported } = fixture();
    const rows = [{ ...exported.rows[0], ip_address: "192.0.2.1", token: "private-unexpected" }, ...exported.rows.slice(1)];
    expect(() => reconcileProviderAudit(trust, observed, { ...exported, rows })).toThrow();
  });
  it("reports a sanitized CLI result and exits nonzero on a gap", async () => {
    const dir = mkdtempSync(join(tmpdir(), "identity-provider-audit-"));
    try {
      const { trust, observed, exported } = fixture();
      const paths = ["trust", "observed", "exported"].map(x => join(dir, x + ".json"));
      [trust, observed, exported].forEach((data, i) => writeFileSync(paths[i]!, JSON.stringify(data)));
      const args = ["--import", "tsx", "scripts/reconcile-provider-audit.ts", ...paths];
      const result = await runAuditCli(args);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).matched).toBe(true);
      exported.rows.pop();
      writeFileSync(paths[2]!, JSON.stringify(exported));
      const failure = await runAuditCli(args);
      expect(failure.status).toBe(1);
      expect(JSON.parse(failure.stdout).matched).toBe(false);
      expect(failure.stdout).not.toContain(id(1));
      writeFileSync(paths[2]!, '{"token":"do-not-print-this"}');
      const invalid = await runAuditCli(args);
      expect(invalid.status).toBe(1);
      expect(invalid.stderr).not.toContain("do-not-print-this");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000); // Three bounded CLI invocations; other fixtures retain their own budgets.
});
