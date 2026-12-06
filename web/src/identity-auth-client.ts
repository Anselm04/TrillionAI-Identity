import { createClient, type SupabaseClient, type SupabaseClientOptions } from "@supabase/supabase-js";
import { captchaFields, type CaptchaAction, type RequestIdentityCaptcha } from "./captcha.ts";
import { validateNewPassword } from "./validation.ts";
import { sameClientSession, type ClientSessionSnapshot } from "./session-continuity.ts";

/** Do not display provider errors that identify an account or enrollment state. */
export function passwordSignInMessage(error: unknown): string {
  const status = typeof error === "object" && error !== null && "status" in error
    ? error.status : undefined;
  if (status === 429) return "Too many sign-in attempts. Try again later.";
  if (typeof status === "number" && (status === 0 || status >= 500)) {
    return "Sign-in is temporarily unavailable. Try again later.";
  }
  return "Unable to sign in. Check your credentials and email verification.";
}

/** Registration feedback never includes provider text about a particular account. */
export function registrationFeedback(error: unknown): "accepted" | "wait" | "password" | "unavailable" {
  if (!error) return "accepted";
  if (typeof error !== "object" || error === null) return "unavailable";
  const code = "code" in error ? error.code : undefined;
  if (code === "user_already_exists" || code === "over_email_send_rate_limit") return "accepted";
  if (code === "weak_password") return "password";
  return "status" in error && error.status === 429 ? "wait" : "unavailable";
}

export type PasswordRecovery = {
  updatePassword(password: string, confirmation: string): Promise<void>;
  revokeSessions(): Promise<void>;
};

/** Use the session supplied by the SDK's PASSWORD_RECOVERY event. */
export function createPasswordRecovery(
  supabase: SupabaseClient,
  recoverySession: ClientSessionSnapshot,
): PasswordRecovery {
  const { auth } = supabase;
  let updated = false;
  let inProgress = false;
  let completed = false;

  async function requireRecoverySession() {
    const { data, error } = await auth.getSession();
    if (error || !sameClientSession(recoverySession, data.session)) {
      throw Error("The recovery session changed. Start password recovery again.");
    }
  }

  return {
    async updatePassword(password, confirmation) {
      if (inProgress || updated) throw Error("The password update is already in progress or complete.");
      const validation = validateNewPassword(password, confirmation);
      if (validation) throw Error(validation);
      inProgress = true;
      try {
        await requireRecoverySession();
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        updated = true;
      } finally {
        inProgress = false;
      }
    },
    async revokeSessions() {
      if (completed) return;
      if (inProgress || !updated) throw Error("Complete the password update before revoking sessions.");
      inProgress = true;
      try {
        await requireRecoverySession();
        const { error } = await auth.signOut({ scope: "global" });
        if (error) throw Error("Password updated. Session revocation could not be confirmed. Retry sign out.");
        completed = true;
      } finally {
        inProgress = false;
      }
    },
  };
}

export type { CaptchaAction, RequestIdentityCaptcha } from "./captcha.ts";

export type SocialProvider = "google" | "apple" | "facebook";
export type SocialLinkAttempt = Readonly<{
  provider: SocialProvider;
  accountId: string;
  expiresAt: number;
}>;
const socialLinkLifetime = 10 * 60_000;
const identityUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const connectedProviders = ["email", "phone", "google", "apple", "facebook", "other"] as const;
export type ConnectedAccountProvider = typeof connectedProviders[number];

type Options = {
  supabase: SupabaseClient;
  verificationUrl: string;
  recoveryUrl: string;
  requestCaptcha?: RequestIdentityCaptcha;
  accountLinkUrl?: string;
  enableGuestAccounts?: boolean;
  enableSmsMfa?: boolean;
  saml?: { providerId: string; redirectTo: string };
  social?: { providers: readonly SocialProvider[]; redirectTo: string };
};

function internationalPhone(value: string): string {
  const phone = value.trim();
  if (!/^\+[1-9][0-9]{1,14}$/.test(phone)) throw Error("Enter a phone number with its country code.");
  return phone;
}

function smsCode(value: string): string {
  const token = value.trim();
  if (!/^[0-9]{1,10}$/.test(token)) throw Error("Enter the SMS verification code.");
  return token;
}

function samlConfiguration({ providerId, redirectTo }: NonNullable<Options["saml"]>) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(providerId)) {
    throw Error("Use a Supabase SSO provider ID.");
  }
  return { providerId, redirectTo: authCallback(redirectTo) };
}

const socialProviders = new Set<SocialProvider>(["google", "apple", "facebook"]);
const guestOperations = new WeakSet<SupabaseClient>();
type GuestWrite = { bearer: string; email: string; password: string; redirect: string };
const guestConversions = new WeakMap<SupabaseClient, { write?: GuestWrite }>();

function authCallback(redirectTo: string) {
  const url = URL.canParse(redirectTo) ? new URL(redirectTo) : null;
  if (!url || url.protocol !== "https:" || url.username || url.password ||
      url.pathname === "/" || url.href !== redirectTo || /[?#*@\s]/.test(redirectTo)) {
    throw Error("Use an exact HTTPS callback URL without query parameters or fragments.");
  }
  return redirectTo;
}

/** Initialise a product's existing Supabase client with a PKCE guest-write guard. */
export function createGuestEnabledSupabaseClient(
  url: string, publicKey: string, options: SupabaseClientOptions<"public"> = {},
) {
  const userEndpoint = new URL(`${url.replace(/\/+$/, "")}/auth/v1/user`);
  if (userEndpoint.protocol !== "https:" || userEndpoint.username || userEndpoint.password ||
      userEndpoint.search || userEndpoint.hash) throw Error("Use an HTTPS authentication provider URL.");
  const outbound = options.global?.fetch ?? globalThis.fetch.bind(globalThis);
  const conversion: { write?: GuestWrite } = {};
  const client = createClient(url, publicKey, {
    ...options,
    auth: { ...options.auth, flowType: "pkce" },
    global: { ...options.global, fetch: async (input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (target.origin !== userEndpoint.origin || target.pathname !== userEndpoint.pathname ||
          method.toUpperCase() !== "PUT") return outbound(input, init);
      const request = new Request(input, init);
      const data = await request.clone().json();
      if (typeof data?.email === "string" && typeof data?.password === "string") {
        const write = conversion.write;
        if (!write || request.headers.get("authorization") !== write.bearer ||
            data.email !== write.email || data.password !== write.password ||
            target.searchParams.getAll("redirect_to").length !== 1 || target.searchParams.get("redirect_to") !== write.redirect ||
            data.code_challenge_method !== "s256" || typeof data.code_challenge !== "string" ||
            !/^[A-Za-z0-9_-]{43}$/.test(data.code_challenge)) {
          return Response.json({ error_code: "guest_write_denied", msg: "Guest operation rejected." }, { status: 403 });
        }
        delete conversion.write;
      }
      return outbound(request, { redirect: "error" });
    } },
  });
  guestConversions.set(client, conversion);
  return client;
}

/** Bind the product's existing Auth client to its registered callbacks. */
export function createIdentityAuth({ supabase, verificationUrl, recoveryUrl, saml, social, requestCaptcha, accountLinkUrl, enableGuestAccounts = false, enableSmsMfa = false }: Options) {
  const { auth } = supabase;
  const sso = saml ? samlConfiguration(saml) : undefined;
  const socialRedirect = social && authCallback(social.redirectTo);
  const linkRedirect = accountLinkUrl && authCallback(accountLinkUrl);
  const enabledSocialProviders = new Set(social?.providers);
  if ([...enabledSocialProviders].some(provider => !socialProviders.has(provider))) {
    throw Error("Unsupported social authentication provider.");
  }
  async function proofFor(action: CaptchaAction) {
    if (!requestCaptcha) return {};
    const before = await auth.getSession();
    if (before.error) throw Error("Unable to check the authentication session.");
    const proof = await captchaFields(requestCaptcha, action);
    const after = await auth.getSession();
    const previous = before.data.session;
    const current = after.data.session;
    if (after.error || ((previous || current) && !sameClientSession(previous, current))) {
      throw Error("The authentication session changed.");
    }
    return proof;
  }
  async function hasSocialIdentity(session: ClientSessionSnapshot, provider: SocialProvider) {
    const result = await auth.getUser(session.access_token).catch(() => null);
    const user = result?.data.user;
    if (!result || result.error || user?.id !== session.user.id ||
        !Array.isArray(user.identities) || user.identities.length > 64 ||
        user.identities.some(row => !row || row.user_id !== user.id ||
          typeof row.provider !== "string" || !row.provider.trim() ||
          (row.provider === provider && (typeof row.identity_id !== "string" || !identityUuid.test(row.identity_id))))) {
      throw Error("Could not verify connected accounts.");
    }
    return user.identities.some(row => row.provider === provider);
  }
  const dedicatedLink = linkRedirect && linkRedirect !== socialRedirect && linkRedirect !== verificationUrl &&
    linkRedirect !== recoveryUrl && linkRedirect !== sso?.redirectTo ? linkRedirect : undefined;
  async function launchSocialAccountLink(provider: SocialProvider, expectedSession: ClientSessionSnapshot, verifyBaseline: boolean) {
    if (!linkRedirect || !enabledSocialProviders.has(provider)) {
      throw Error("Account linking is unavailable for this provider.");
    }
    async function requireSession() {
      const current = await auth.getSession();
      if (current.error || !sameClientSession(expectedSession, current.data.session)) {
        throw Error("The authentication session changed.");
      }
    }
    await requireSession();
    const assurance = await auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || assurance.data.currentLevel !== "aal2") {
      throw Error("Complete two-step verification before connecting an account.");
    }
    await requireSession();
    if (verifyBaseline) {
      if (!dedicatedLink) throw Error("Use a dedicated account-link callback.");
      if (await hasSocialIdentity(expectedSession, provider)) throw Error("This provider is already connected.");
      await requireSession();
    }
    const result = await auth.linkIdentity({
      provider, options: { redirectTo: linkRedirect, skipBrowserRedirect: true },
    });
    await requireSession();
    const url = result.data?.url ? URL.parse(result.data.url) : null;
    if (result.error || result.data.provider !== provider || !url ||
        url.protocol !== "https:" || url.username || url.password || url.hash) {
      throw Error("Could not start account linking.");
    }
    return { url: url.href, accountId: expectedSession.user.id };
  }
  async function requireGuestSession(expected: ClientSessionSnapshot) {
    const current = await auth.getSession();
    if (current.error || !sameClientSession(expected, current.data.session) ||
        current.data.session?.user.is_anonymous !== true) {
      throw Error("The guest session changed.");
    }
    return current.data.session;
  }
  async function runGuest<T>(work: () => Promise<T>) {
    if (!enableGuestAccounts || guestOperations.has(supabase)) throw Error("Guest account operation is unavailable.");
    guestOperations.add(supabase);
    try { return await work(); }
    finally { guestOperations.delete(supabase); }
  }
  async function requireSmsSession(expected: ClientSessionSnapshot) {
    if (!enableSmsMfa) throw Error("SMS verification is unavailable.");
    const { data, error } = await auth.getSession();
    const session = data.session;
    if (error || !session || session.user.is_anonymous || !sameClientSession(expected, session)) {
      throw Error("The authentication session changed.");
    }
  }
  return {
    signInAsGuest: () => runGuest(async () => {
      const options = await proofFor("sign-up");
      const current = await auth.getSession();
      if (current.error || current.data.session) throw Error("Sign out before starting a guest session.");
      const result = await auth.signInAnonymously({ options }).catch(() => null);
      const session = result?.data.session;
      if (!result || result.error || !session || result.data.user?.id !== session.user.id ||
          result.data.user.is_anonymous !== true) throw Error("Guest sign-in could not be confirmed.");
      await requireGuestSession(session);
      return session;
    }),
    requestGuestConversion: (expected: ClientSessionSnapshot, email: string, password: string, confirmation: string) =>
      runGuest(async () => {
        const conversion = guestConversions.get(supabase);
        if (!conversion) throw Error("Guest conversion requires a guest-enabled authentication client.");
        const address = email.trim();
        if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw Error("Enter a valid email address.");
        const validation = validateNewPassword(password, confirmation);
        if (validation) throw Error(validation);
        const redirect = authCallback(verificationUrl);
        await requireGuestSession(expected);
        const verified = await auth.getUser(expected.access_token).catch(() => null);
        if (!verified || verified.error || verified.data.user?.id !== expected.user.id ||
            verified.data.user.is_anonymous !== true) throw Error("The guest account could not be verified.");
        const current = await requireGuestSession(expected);
        conversion.write = { bearer: `Bearer ${current.access_token}`, email: address, password, redirect };
        const result = await auth.updateUser({ email: address, password }, { emailRedirectTo: redirect })
          .catch(() => null).finally(() => { delete conversion.write; });
        await requireGuestSession(expected);
        if (!result || result.error || result.data.user?.id !== expected.user.id ||
            result.data.user.is_anonymous !== true || result.data.user.email_confirmed_at) {
          throw Error("Guest conversion could not be confirmed as pending.");
        }
        return { pending: true } as const;
      }),
    async signInWithSocial(provider: SocialProvider) {
      if (!socialRedirect || !enabledSocialProviders.has(provider)) {
        throw Error("This social sign-in provider is not configured.");
      }
      return auth.signInWithOAuth({
        provider,
        options: { redirectTo: socialRedirect, skipBrowserRedirect: true },
      });
    },
    async startSocialAccountLink(provider: SocialProvider, expectedSession: ClientSessionSnapshot) {
      return launchSocialAccountLink(provider, expectedSession, false);
    },
    async prepareSocialAccountLink(provider: SocialProvider, expectedSession: ClientSessionSnapshot) {
      const { url, accountId } = await launchSocialAccountLink(provider, expectedSession, true);
      return { url, attempt: { provider, accountId, expiresAt: Date.now() + socialLinkLifetime } as SocialLinkAttempt };
    },
    /** After the host's normal PKCE exchange. Never exchanges or returns credentials. */
    async confirmSocialAccountLink(callback: string, attempt: SocialLinkAttempt, callbackSession: ClientSessionSnapshot) {
      const now = Date.now();
      const parsed = typeof callback === "string" && callback.length <= 4096 ? URL.parse(callback) : null;
      const code = parsed?.searchParams.get("code");
      if (!dedicatedLink || !attempt || !enabledSocialProviders.has(attempt.provider) ||
          !Number.isSafeInteger(attempt.expiresAt) || attempt.expiresAt <= now || attempt.expiresAt - now > socialLinkLifetime ||
          !parsed || parsed.hash || callback.split("?")[0] !== dedicatedLink ||
          parsed.searchParams.size !== 1 || !code || /\s/.test(code) ||
          !callbackSession || callbackSession.user.id !== attempt.accountId) {
        throw Error("Could not verify account linking.");
      }
      const initial = await auth.getSession();
      if (initial.error || !sameClientSession(callbackSession, initial.data.session)) {
        throw Error("The authentication session changed.");
      }
      const linked = await hasSocialIdentity(callbackSession, attempt.provider);
      const latest = await auth.getSession();
      if (latest.error || !sameClientSession(callbackSession, latest.data.session)) {
        throw Error("The authentication session changed.");
      }
      if (!linked || Date.now() >= attempt.expiresAt) throw Error("Could not verify account linking.");
      return { linked: true } as const;
    },
    async signInWithSaml() {
      if (!sso) throw Error("SAML sign-in is not configured.");
      return auth.signInWithSSO({
        providerId: sso.providerId,
        options: { redirectTo: sso.redirectTo, ...await proofFor("saml") },
      });
    },
    signIn: async (email: string, password: string) =>
      auth.signInWithPassword({ email: email.trim(), password,
        ...(requestCaptcha && { options: await proofFor("sign-in") }) }),
    signUp: async (email: string, password: string) =>
      auth.signUp({ email: email.trim(), password,
        options: { emailRedirectTo: verificationUrl, ...await proofFor("sign-up") } }),
    signUpWithPhone: async (phone: string, password: string) =>
      auth.signUp({ phone: internationalPhone(phone), password,
        options: { channel: "sms", ...await proofFor("sign-up") } }),
    signInWithPhone: async (phone: string, password: string) =>
      auth.signInWithPassword({ phone: internationalPhone(phone), password,
        ...(requestCaptcha && { options: await proofFor("sign-in") }) }),
    requestSmsSignIn: async (phone: string) =>
      auth.signInWithOtp({ phone: internationalPhone(phone),
        options: { channel: "sms", shouldCreateUser: false, ...await proofFor("sms-code") } }),
    verifySmsCode: (phone: string, code: string) =>
      auth.verifyOtp({ phone: internationalPhone(phone), token: smsCode(code), type: "sms" }),
    /** Ask the existing provider to initiate verification, not update the
     * app's accepted contact. The provider owns mail and link redemption. */
    async requestEmailChange(value: string, expectedSession?: ClientSessionSnapshot) {
      const email = value.trim();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw Error("Enter a valid new email address.");
      }
      const redirect = authCallback(verificationUrl);
      const captured = await auth.getSession().catch(() => null);
      const started = captured?.data.session;
      if (!captured || captured.error || !started) throw Error("Sign in again to request an email change.");
      if (!sameClientSession(expectedSession ?? started, started)) {
        throw Error("The authentication session changed.");
      }
      const previousEmail = (started.user.email ?? "").toLowerCase();
      if (email.toLowerCase() === previousEmail) throw Error("Enter a different email address.");
      const response = await auth.updateUser({ email }, { emailRedirectTo: redirect }).catch(() => null);
      if (!response || response.error) throw Error("Could not request the email change. Please retry.");
      const current = await auth.getSession().catch(() => null);
      if (!current || current.error || !sameClientSession(started, current.data.session)) {
        throw Error("The authentication session changed.");
      }
      if (response.data.user?.id !== started.user.id ||
          (response.data.user.email ?? "").toLowerCase() !== previousEmail ||
          (current.data.session?.user.email ?? "").toLowerCase() !== previousEmail) {
        throw Error("Could not verify that the email change is pending confirmation.");
      }
      return { pending: true } as const;
    },
    /** Read-only provider inventory. Do not project private identity metadata. */
    async listConnectedAccounts(expectedSession?: ClientSessionSnapshot): Promise<ConnectedAccountProvider[]> {
      const initial = await auth.getSession().catch(() => null);
      const captured = initial?.data.session;
      if (!initial || initial.error || !captured || !sameClientSession(expectedSession ?? captured, captured)) {
        throw Error("The authentication session changed.");
      }
      const result = await auth.getUser(captured.access_token).catch(() => null);
      const current = await auth.getSession().catch(() => null);
      if (!current || current.error || !sameClientSession(captured, current.data.session)) {
        throw Error("The authentication session changed.");
      }
      const user = result?.data?.user;
      const rows = user?.identities;
      const unavailable = () => Error("Could not verify connected accounts.");
      if (!result || result.error || user?.id !== captured.user.id || !Array.isArray(rows) || rows.length > 64) {
        throw unavailable();
      }
      const present = new Set<string>();
      for (const row of rows) {
        if (!row || row.user_id !== user.id || typeof row.provider !== "string" || !row.provider.trim()) {
          throw unavailable();
        }
        present.add(connectedProviders.some(provider => provider === row.provider) ? row.provider : "other");
      }
      return connectedProviders.filter(provider => present.has(provider));
    },
    async requestPhoneVerification(phoneNumber: string) {
      const phone = internationalPhone(phoneNumber);
      const { data, error } = await auth.getSession();
      if (error) throw error;
      const started = data.session;
      if (!started) throw Error("Sign in to verify a phone number.");
      if (!sameClientSession(started, started)) throw Error("The authentication session changed.");
      const phoneDigits = phone.slice(1);
      if (started.user.phone?.replace(/^\+/, "") === phoneDigits) {
        throw Error("Enter a different phone number.");
      }
      const requested = await auth.updateUser({ phone });
      if (requested.error) throw requested.error;
      const latest = await auth.getSession();
      if (latest.error || !sameClientSession(started, latest.data.session)) {
        throw Error("The authentication session changed.");
      }
      let verifying = false;
      let completed = false;
      return async (code: string) => {
        const token = smsCode(code);
        if (completed) throw Error("Phone verification is already completed.");
        if (verifying) throw Error("Phone verification is already in progress.");
        verifying = true;
        try {
          const current = await auth.getSession();
          if (current.error || !sameClientSession(started, current.data.session)) {
            throw Error("The authentication session changed.");
          }
          const result = await auth.verifyOtp({ phone, token, type: "phone_change" });
          if (result.error) return result;
          const after = await auth.getSession();
          const { session, user } = result.data;
          if (!session && !user) {
            if (after.error || !sameClientSession(started, after.data.session)) {
              throw Error("The authentication session changed.");
            }
            return result;
          }
          // The provider can issue a fresh session on successful verification.
          // It must still be the same account and the verified destination.
          if (!session || !user || user.id !== started.user.id || session.user.id !== started.user.id ||
              user.phone?.replace(/^\+/, "") !== phoneDigits ||
              !Number.isFinite(Date.parse(user.phone_confirmed_at ?? "")) ||
              after.error || !sameClientSession(session, after.data.session)) {
            throw Error("The requested phone change was not confirmed.");
          }
          completed = true;
          return result;
        } finally {
          verifying = false;
        }
      };
    },
    requestRecovery: async (email: string) =>
      auth.resetPasswordForEmail(email.trim(), { redirectTo: recoveryUrl, ...await proofFor("password-recovery") }),
    resendVerification: async (email: string) =>
      auth.resend({ type: "signup", email: email.trim(),
        options: { emailRedirectTo: verificationUrl, ...await proofFor("resend-verification") } }),
    // Choose a callback handler based on the product route and email template.
    exchangeCallbackCode: (code: string) => {
      if (!code.trim()) throw Error("Missing authentication callback code.");
      return auth.exchangeCodeForSession(code);
    },
    verifyEmailLink: (tokenHash: string, purpose: "signup" | "recovery") => {
      if (!tokenHash.trim()) throw Error("Missing email verification token.");
      if (purpose !== "signup" && purpose !== "recovery") throw Error("Invalid email verification purpose.");
      return auth.verifyOtp({ token_hash: tokenHash, type: purpose });
    },
    async verifyAccessToken(accessToken: string) {
      if (!accessToken.trim()) throw Error("Missing access token.");
      const { data, error } = await auth.getUser(accessToken);
      if (error) throw error;
      if (!data.user) throw Error("Unable to verify the session user.");
      return data.user;
    },
    mfa: {
      assurance: () => auth.mfa.getAuthenticatorAssuranceLevel(),
      listFactors: () => auth.mfa.listFactors(),
      enrollTotp: (friendlyName: string) => auth.mfa.enroll({ factorType: "totp", friendlyName }),
      async enrollSms(expected: ClientSessionSnapshot, phone: string) {
        await requireSmsSession(expected);
        const { data, error } = await auth.mfa.enroll({ factorType: "phone", phone: internationalPhone(phone) });
        await requireSmsSession(expected);
        if (error || data.type !== "phone" || !identityUuid.test(data.id)) throw Error("Unable to start SMS enrollment.");
        return data.id;
      },
      async requestSmsChallenge(expected: ClientSessionSnapshot, factorId: string) {
        await requireSmsSession(expected);
        // Enrollment may not refresh the local user. Verify the ownership and type against Auth.
        const { data: user, error: denied } = await auth.getUser(expected.access_token);
        if (denied || user.user?.id !== expected.user.id || user.user.is_anonymous ||
            !identityUuid.test(factorId) || !user.user.factors?.some(row => row.id === factorId && row.factor_type === "phone")) {
          throw Error("The SMS factor is unavailable.");
        }
        await requireSmsSession(expected);
        const { data, error } = await auth.mfa.challenge({ factorId, channel: "sms" });
        await requireSmsSession(expected);
        if (error || !identityUuid.test(data.id) || !Number.isSafeInteger(data.expires_at)) {
          throw Error("Unable to request an SMS challenge.");
        }
        let submitted = false;
        return async (value: string) => {
          const code = smsCode(value);
          if (submitted || Date.now() >= data.expires_at * 1000) throw Error("Request a new SMS challenge.");
          submitted = true;
          await requireSmsSession(expected);
          const result = await auth.mfa.verify({ factorId, challengeId: data.id, code });
          await requireSmsSession(expected);
          if (result.error) throw Error("Could not verify the SMS code.");
          return result.data;
        };
      },
      // Adapted from Supabase Studio's mfaUnenroll mutation. The host owns UI refresh.
      async unenrollFactor(factorId: string) {
        const { error, data } = await auth.mfa.unenroll({ factorId });
        if (error) throw error;
        return data;
      },
      verifyTotp: (factorId: string, code: string) =>
        auth.mfa.challengeAndVerify({ factorId, code: code.trim() }),
    },
    getSession: () => auth.getSession(),
    onAuthStateChange: (callback: Parameters<typeof auth.onAuthStateChange>[0]) =>
      auth.onAuthStateChange(callback),
    signOut: (scope?: "local" | "global" | "others") => scope ? auth.signOut({ scope }) : auth.signOut(),
  };
}
