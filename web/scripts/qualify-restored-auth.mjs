import { readFileSync } from 'node:fs';

// The wrapper provisions the synthetic account, backups, credentials, and
// loopback database together, then removes its private working directory.
const endpoint = 'http://127.0.0.1:38881';
const request = (path, init) => fetch(endpoint + path, {
  ...init, signal: AbortSignal.timeout(5000), redirect: 'error',
});
try {
  const { accountId, email } = JSON.parse(readFileSync(process.env.LOCAL_RESTORE_ACCOUNT_FILE, 'utf8'));
  const password = process.env.LOCAL_RESTORE_FIXTURE_PASSWORD;
  if (!/^[0-9a-f-]{36}$/i.test(accountId) || !/^new-[0-9a-f-]{36}@identity\.invalid$/i.test(email) ||
      !/^[0-9a-f]{64}$/i.test(password)) throw Error('Invalid restore fixture metadata');
  const signed = await request('/token?grant_type=password', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!signed.ok) throw Error('Restored sign-in was rejected');
  const session = await signed.json();
  if (typeof session.access_token !== 'string' || session.user?.id !== accountId) {
    throw Error('Restored session did not belong to the original account');
  }
  const fetched = await request('/user', { headers: { authorization: 'Bearer ' + session.access_token } });
  if (!fetched.ok) throw Error('Restored session could not be verified');
  const account = await fetched.json();
  if (account?.id !== accountId || account?.email !== email || !account?.email_confirmed_at) {
    throw Error('Restored verified account did not match the original');
  }
  console.log('PASS reattached disposable Auth signs into the original verified account with a fresh session');
} catch {
  console.error('Restored disposable Auth could not verify a fresh sign-in for the original account.');
  process.exitCode = 1;
}
