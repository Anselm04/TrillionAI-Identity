import { Client } from "pg";
import { z } from "zod";
import { startVerifiedOwnerReplacement, type OwnerRecoveryOperatorDatabase } from "../src/owner-recovery-record.js";

const uuid = z.string().uuid();
const replacementStatus = z.enum([
  "waiting_for_verification", "expired_same_session_only",
  "verified_factor_pending_completion", "incident_hold", "no_matching_hold",
]);
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("issue"), ownerId: uuid, enrollmentId: uuid, sessionId: uuid,
    evidenceSha256: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.strictObject({ action: z.literal("start"), challengeId: uuid,
    ownerSignature: z.string().regex(/^[a-f0-9]{128}$/),
    approverSignature: z.string().regex(/^[a-f0-9]{128}$/) }),
  z.strictObject({ action: z.literal("status"), ownerId: uuid, challengeId: uuid }),
  z.strictObject({ action: z.literal("finish"), challengeId: uuid, factorId: uuid }),
]);

async function readRequest() {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > 8192) throw Error("Recovery request exceeds its size limit.");
    chunks.push(bytes);
  }
  return action.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

function settings() {
  const issuer = new URL(process.env.IDENTITY_OWNER_RECOVERY_ISSUER ?? "");
  if (issuer.protocol !== "https:" || issuer.href !== issuer.origin + "/auth/v1") {
    throw Error("Invalid trusted recovery issuer.");
  }
  const database = new URL(process.env.IDENTITY_OWNER_RECOVERY_DATABASE_URL ?? "");
  if (!["postgres:", "postgresql:"].includes(database.protocol) || !database.hostname ||
      database.href.includes("?") || database.href.includes("#")) {
    throw Error("Invalid operator database address.");
  }
  return { issuer: issuer.href, connectionString: database.href };
}

async function main() {
  const request = await readRequest();
  const config = settings();
  const client = new Client({ connectionString: config.connectionString, ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  await client.connect();
  try {
    const db: OwnerRecoveryOperatorDatabase = {
      async inTransaction(work) {
        await client.query("begin");
        try {
          const result = await work(client);
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        }
      },
    };
    switch (request.action) {
      case "issue": {
        const result = await client.query(
          `select id, owner_user_id, issuer, issued_at_ms::text, expires_at_ms::text, evidence_sha256
           from public.identity_issue_owner_replacement($1, $2, $3, $4, $5)`,
          [request.ownerId, request.enrollmentId, request.sessionId, config.issuer, request.evidenceSha256],
        );
        if (!result.rows[0]?.id) throw Error("No eligible recovery session.");
        return { ...result.rows[0], sessionId: request.sessionId };
      }
      case "start": {
        const result = await startVerifiedOwnerReplacement(db, request.challengeId, {
          ownerSignature: Buffer.from(request.ownerSignature, "hex"),
          approverSignature: Buffer.from(request.approverSignature, "hex"),
        }, config.issuer);
        if (!result) throw Error("No fresh replacement authorization.");
        return result;
      }
      case "status": {
        const { rows } = await client.query(
          "select public.identity_owner_replacement_status($1, $2, $3) as status",
          [request.ownerId, request.challengeId, config.issuer],
        );
        if (rows.length !== 1 || !Object.hasOwn(rows[0], "status")) throw Error("Status could not be confirmed.");
        return { status: replacementStatus.parse(rows[0].status === null ? "no_matching_hold" : rows[0].status) };
      }
      case "finish": {
        const result = await client.query(
          `select public.identity_finish_owner_replacement($1::uuid, $2::uuid) as completed
           where exists (
             select 1 from public.identity_owner_recovery_challenges where id=$1::uuid and issuer=$3
           )`, [request.challengeId, request.factorId, config.issuer]);
        if (result.rows[0]?.completed !== true) throw Error("Replacement could not be confirmed.");
        return { completed: true };
      }
    }
  } finally {
    await client.end();
  }
}

main().then(
  result => console.log(JSON.stringify(result)),
  () => { console.error("Owner factor replacement command failed or its outcome is unconfirmed."); process.exitCode = 1; },
);
