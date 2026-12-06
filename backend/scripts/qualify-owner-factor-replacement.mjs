import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { startVerifiedOwnerReplacement } from '../dist/owner-recovery-record.js';

const issuer = 'https://127.0.0.1:38444/auth/v1';
const hash = value => createHash('sha256').update(value).digest('hex');

export async function qualifyOwnerReplacement({ owner, ownerToken, ordinaryToken, additionalClient,
  ordinaryAccountUrl, ping, fixtureAuthenticatorCode }) {
  assert.equal(process.env.LOCAL_API_OWNER_REPLACEMENT, 'true');
  assert.match(owner.email, /^stepup-[0-9a-f-]+@identity\.invalid$/);
  assert.equal(new URL(ordinaryAccountUrl).hostname, '127.0.0.1');
  // Access only the disposable cluster created by the parent harness. Never
  // accept an operator URL, real enrollment data, or external key material.
  const sql = new Client({ host: '127.0.0.1', port: 38432, user: 'postgres', database: 'postgres',
    password: readFileSync('pg-password', 'utf8').trim(), connectionTimeoutMillis: 2000,
    statement_timeout: 5000 });
  await sql.connect();
  try {
    const first = await owner.provider.auth.signInWithPassword({email: owner.email, password: owner.password});
    const held = first.data.session;
    assert.ok(!first.error && held?.user.id === owner.uid, 'provider issued a first-party fixture session');
    const claims = JSON.parse(Buffer.from(held.access_token.split('.')[1], 'base64url'));
    assert.equal(claims.aal, 'aal1', 'held session remains at password assurance');
    const holderKeys = [generateKeyPairSync('ed25519'), generateKeyPairSync('ed25519')];
    const publicKeys = holderKeys.map(({publicKey}) =>
      publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'));
    const enrollment = (await sql.query(
      'select public.identity_set_owner_recovery_enrollment($1,null,$2,$3) as id',
      [owner.uid, ...publicKeys])).rows[0].id;
    assert.ok(enrollment, 'disposable enrollment created with distinct keys');
    const evidence = hash('synthetic qualification evidence');
    const ticket = (await sql.query(
      `select id, issuer, owner_user_id, issued_at_ms::text, expires_at_ms::text, evidence_sha256
       from public.identity_issue_owner_replacement($1,$2,$3,$4,$5)`,
      [owner.uid, enrollment, claims.session_id, issuer, evidence])).rows[0];
    assert.ok(ticket.id && ticket.issuer === issuer && ticket.owner_user_id === owner.uid, 'exact challenge issued');
    assert.equal(ticket.evidence_sha256,
      hash('trillionai.identity.owner-factor-replacement.v1:'+claims.session_id+':'+evidence));
    const signatures = ['owner','approver'].map((role,i) => sign(null,Buffer.from(JSON.stringify([
      'trillionai.identity.owner-totp-recovery.v1',role,issuer,owner.uid,ticket.id,
      Number(ticket.issued_at_ms), Number(ticket.expires_at_ms), ticket.evidence_sha256,
    ])),holderKeys[i].privateKey));
    const db = { async inTransaction(work) {
      await sql.query('begin');
      try {
        const result = await work(sql);
        await sql.query('commit');
        return result;
      } catch (error) {
        await sql.query('rollback');
        throw error;
      }
    } };
    const start = await startVerifiedOwnerReplacement(db,ticket.id,{
      ownerSignature:signatures[0], approverSignature:signatures[1],
    },issuer);
    assert.ok(start?.transcriptSha256, 'real verifier and DB started the dual-authorized hold');
    assert.equal((await ping(ownerToken)).status,401,'prior owner session cannot access Identity');
    assert.equal((await ping(held.access_token)).status,401,'held session cannot access Identity');
    const status = async () => (await sql.query(
      'select public.identity_owner_replacement_status($1,$2,$3) as value',
      [owner.uid,ticket.id,issuer])).rows[0].value;
    assert.equal(await status(),'waiting_for_verification');
    const heldLogin = await additionalClient.auth.signInWithPassword({email: owner.email, password: owner.password});
    assert.ok(heldLogin.error && !heldLogin.data.session,'Auth issues no new owner session during the hold');
    const replacement = await owner.flow.mfa.enrollTotp('Disposable replacement');
    assert.ok(!replacement.error && replacement.data?.type==='totp','provider enrolled on held session');
    const factor = replacement.data;
    const verify = async () => owner.flow.mfa.verifyTotp(factor.id,
      fixtureAuthenticatorCode(factor.totp.secret,Math.floor(Date.now()/30_000)));
    assert.ok(!(await verify()).error,'Auth verified TOTP on the held session');
    assert.equal(await status(),'verified_factor_pending_completion');
    const stepped = (await owner.flow.getSession()).data.session;
    assert.equal((await ping(stepped.access_token)).status,401,'verified factor alone does not lift the hold');
    const finish = (await sql.query('select public.identity_finish_owner_replacement($1,$2) as done',
      [ticket.id,factor.id])).rows[0].done;
    assert.equal(finish,true,'operator completed against the actual Auth-linked factor');
    assert.equal((await ping(stepped.access_token)).status,401,'completion revokes the held session');
    const retained = (await sql.query(`select count(*)=1 and coalesce(bool_and(id=$2
      and factor_type='totp' and status='verified'),false) as correct
      from auth.mfa_factors where user_id=$1`,[owner.uid,factor.id])).rows[0].correct;
    assert.equal(retained,true,'only the verified replacement factor remains');
    const again = await owner.provider.auth.signInWithPassword({email: owner.email, password: owner.password});
    assert.ok(!again.error && again.data.session?.user.id===owner.uid,'ordinary sign-in resumes');
    assert.equal((await ping(again.data.session.access_token)).status,401,'password alone still cannot use owner routes');
    assert.ok(!(await verify()).error,'replacement authenticator works on normal sign-in');
    assert.ok((await ping((await owner.flow.getSession()).data.session.access_token)).ok,'owner access restored with fresh verified MFA');
    assert.ok((await fetch(ordinaryAccountUrl,{headers:{authorization:'Bearer '+ordinaryToken},
      signal:AbortSignal.timeout(5000)})).ok,'unrelated account retained access');
    assert.deepEqual((await sql.query(`select action from public.identity_audit_log where user_id=$1
      and action in ('owner_factor_replacement_started','owner_factor_replacement_completed') order by id`,
      [owner.uid])).rows.map(row=>row.action),['owner_factor_replacement_started','owner_factor_replacement_completed']);
    console.log('PASS disposable owner factor replacement: dual proof, held-session real Auth TOTP, continued MFA, separate account and two audits');
  } finally { await sql.end(); }
}
