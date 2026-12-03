import { z } from "zod";

const expected = {
  verified_email_signup: ["email_confirmed", "user_signedup"],
  password_login: ["session_issued", "login"],
  password_update: ["password_changed", "user_updated_password"],
  recovery_requested: ["request_observed", "user_recovery_requested"],
  totp_enrollment: ["pending_factor_created", "factor_in_progress"],
  totp_verification: ["aal2_observed", "verification_attempted"],
  logout: ["session_revoked", "logout"],
} as const;

const scenarios = Object.keys(expected) as Array<keyof typeof expected>;
const id = z.string().length(36).regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
const epoch = z.number().int().min(1).max(253402300799999);
const label = z.string().min(1).max(64).regex(/^[a-z][a-z0-9_]*$/);
const binding = {
  issuer: z.string().max(2048).refine(value => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && u.pathname === "/auth/v1" && value === u.origin + u.pathname;
    } catch {
      return false;
    }
  }),
  runId: id,
  evidenceMode: z.enum(["synthetic", "configured_test"]),
};
const trustSchema = z.object(binding).strict();
const observationsSchema = trustSchema.extend({
  version: z.literal(1),
  cases: z.array(z.object({
    scenario: z.enum(scenarios),
    outcome: label,
    actorId: id,
    fromMs: epoch,
    toMs: epoch,
  }).strict()).length(scenarios.length),
});
const exportSchema = trustSchema.extend({
  version: z.literal(1),
  source: z.literal("provider_database_projection"),
  rows: z.array(z.object({
    id,
    actorId: id,
    createdMs: epoch,
    action: label,
  }).strict()).max(1000),
});

type MatchStatus = "matched" | "missing_observed_outcome" | "missing_event" | "ambiguous_event";

/** Reconcile a predeclared, isolated test run. An offline input bundle is not
 * proof of source provenance, production coverage, delivery, or durable custody. */
export function reconcileProviderAudit(trusted: unknown, observations: unknown, projectedRows: unknown) {
  const trust = trustSchema.parse(trusted);
  const observed = observationsSchema.parse(observations);
  const projected = exportSchema.parse(projectedRows);
  const hasBinding = (source: z.infer<typeof trustSchema>) =>
    source.issuer === trust.issuer && source.runId === trust.runId && source.evidenceMode === trust.evidenceMode;
  if (!hasBinding(observed) || !hasBinding(projected)) throw Error("Provider audit evidence binding does not match.");

  if (new Set(observed.cases.map(row => row.scenario)).size !== scenarios.length ||
      new Set(observed.cases.map(row => row.actorId)).size !== scenarios.length ||
      observed.cases.some(row => row.toMs <= row.fromMs || row.toMs - row.fromMs > 600_000) ||
      new Set(projected.rows.map(row => row.id)).size !== projected.rows.length) {
    throw Error("Provider audit scenario or event boundaries are invalid.");
  }

  const cases = scenarios.map(scenario => {
    const row = observed.cases.find(c => c.scenario === scenario)!;
    const [outcome, action] = expected[scenario];
    let status: MatchStatus = "missing_observed_outcome";
    if (row.outcome === outcome) {
      const count = projected.rows.filter(event => event.actorId === row.actorId &&
        event.action === action && event.createdMs >= row.fromMs && event.createdMs < row.toMs).length;
      status = count === 1 ? "matched" : count === 0 ? "missing_event" : "ambiguous_event";
    }
    return { scenario, status };
  });
  return { evidenceMode: trust.evidenceMode, matched: cases.every(c => c.status === "matched"), cases };
}
