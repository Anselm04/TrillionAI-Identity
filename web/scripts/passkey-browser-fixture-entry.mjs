import { createClient } from '@supabase/supabase-js';

const { auth } = createClient(location.origin, 'synthetic-local-publishable-key', {
  auth: { flowType: 'pkce', autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

globalThis.runIdentityPasskeyFixture = async ({ claimant, control }) => {
  const unsigned = await auth.registerPasskey();
  if (!unsigned.error || unsigned.data) return 'unsigned registration';
  const login = await auth.signInWithPassword({ email: claimant.email, password: claimant.password });
  if (login.error || login.data.session?.user.id !== claimant.userId) return 'password sign-in';
  const registration = await auth.registerPasskey();
  if (registration.error || !registration.data?.id) return 'authenticated registration';
  const list = await auth.passkey.list();
  if (list.error || list.data?.length !== 1 || list.data[0].id !== registration.data.id) return 'own passkey inventory';
  const exit = await auth.signOut({ scope: 'local' });
  if (exit.error || (await auth.getSession()).data.session) return 'local sign-out';
  const controlLogin = await auth.signInWithPassword({ email: control.email, password: control.password });
  if (controlLogin.error || controlLogin.data.session?.user.id !== control.userId) return 'control sign-in';
  const controlList = await auth.passkey.list();
  if (controlList.error || !Array.isArray(controlList.data) || controlList.data.length) return 'separate account inventory';
  const controlExit = await auth.signOut({ scope: 'local' });
  if (controlExit.error || (await auth.getSession()).data.session) return 'control sign-out';
  const stop = new AbortController();
  stop.abort();
  const cancelled = await auth.signInWithPasskey({ options: { signal: stop.signal } });
  if (!cancelled.error || (await auth.getSession()).data.session) return 'cancelled sign-in';
  const result = await auth.signInWithPasskey();
  if (result.error || result.data?.session?.user.id !== claimant.userId) return 'passkey sign-in';
  const verified = await auth.getUser();
  return !verified.error && verified.data.user?.id === claimant.userId ? 'pass' : 'provider-confirmed account';
};
