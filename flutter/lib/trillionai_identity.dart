// Sign-in and registration are derived from the Apache-2.0 Supabase Flutter MFA
// example. See third_party/supabase/NOTICE.md for the exact source.
import 'package:supabase_flutter/supabase_flutter.dart';

import 'auth_callbacks.dart';
import 'identity_captcha.dart';
import 'session_continuity.dart';
import 'validation.dart';
import 'native_recovery_completion.dart';

export 'native_recovery_completion.dart' show NativeRecoveryCompletion, RecoverySignOutUnconfirmed;
export 'auth_callbacks.dart' show AuthCallbacks;
export 'identity_captcha.dart';
export 'identity_policy_receipts.dart';
export 'identity_policy_review.dart' show IdentityPolicyReview;
export 'identity_api.dart' show IdentityApi, IdentityRequestException;
export 'identity_native_passkeys.dart';
export 'communication_preferences.dart' show CommunicationPreferences, CommunicationPreferenceRequest;
export 'native_auth_storage.dart' show identityFlutterAuthOptions, IdentityCredentialStorageUnavailable;
export 'identity_native_local_unlock.dart' show IdentityNativeLocalUnlock;
export 'signup_waitlist.dart' show SignupWaitlist, nativeSignupWaitlistEnabled;

String _internationalPhone(String value) {
  final phone = value.trim();
  if (!RegExp(r'^\+[1-9][0-9]{1,14}$').hasMatch(phone)) {
    throw ArgumentError('Enter a phone number with its country code.');
  }
  return phone;
}

String _smsCode(String value) {
  final token = value.trim();
  if (!RegExp(r'^[0-9]{1,10}$').hasMatch(token)) {
    throw ArgumentError('Enter the SMS verification code.');
  }
  return token;
}

/// A product's configured Supabase SAML connection and exact callback.
class SamlSignInConfiguration {
  SamlSignInConfiguration({
    required this.providerId,
    required String redirectTo,
  }) : redirectTo = validateAuthCallbackUrl(redirectTo) {
    if (!RegExp(r'^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$',
        caseSensitive: false).hasMatch(providerId)) {
      throw ArgumentError('Use a Supabase SSO provider ID.');
    }
  }

  final String providerId;
  final String redirectTo;
}

/// Social connections supported by the embedded client.
enum IdentitySocialProvider {
  google(OAuthProvider.google),
  apple(OAuthProvider.apple),
  facebook(OAuthProvider.facebook);

  const IdentitySocialProvider(this.provider);
  final OAuthProvider provider;
}

/// Non-credential state kept by the host for a single account-link callback.
class SocialAccountLinkAttempt {
  const SocialAccountLinkAttempt(this.provider, this.accountId, this.expiresAt);
  final IdentitySocialProvider provider;
  final String accountId;
  final DateTime expiresAt;
}

const _socialLinkLifetime = Duration(minutes: 10);
final _socialIdentityId = RegExp(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$', caseSensitive: false);

class SocialSignInConfiguration {
  SocialSignInConfiguration({
    required Set<IdentitySocialProvider> providers,
    required String redirectTo,
  }) : providers = Set.unmodifiable(providers),
       redirectTo = validateAuthCallbackUrl(redirectTo);

  final Set<IdentitySocialProvider> providers;
  final String redirectTo;
}

/// Fixed display categories only. Never expose provider metadata or account IDs.
enum ConnectedAccountProvider {
  email, phone, google, apple, facebook, other
}

/// Product-embedded authentication using the product's configured Supabase client.
class IdentityAuth {
  const IdentityAuth({
    required SupabaseClient supabase,
    this.verificationUrl,
    this.recoveryUrl,
    this.saml,
    this.social,
    this.requestCaptcha,
    this.accountLinkUrl,
    this.enableGuestAccounts = false,
    this.enableSmsMfa = false,
  }) : _supabase = supabase;

  final SupabaseClient _supabase;
  final String? verificationUrl;
  final String? recoveryUrl;
  final SamlSignInConfiguration? saml;
  final SocialSignInConfiguration? social;
  final RequestIdentityCaptcha? requestCaptcha;
  final String? accountLinkUrl;
  final bool enableGuestAccounts;
  final bool enableSmsMfa;
  static final _guestOperations = Expando<bool>();

  Future<T> _runGuest<T>(Future<T> Function() work) async {
    if (!enableGuestAccounts || _guestOperations[_supabase] == true) {
      throw StateError('Guest account operation is unavailable.');
    }
    _guestOperations[_supabase] = true;
    try {
      return await work();
    } finally {
      _guestOperations[_supabase] = null;
    }
  }

  Future<String?> _captcha(IdentityCaptchaAction action) async {
    final before = _supabase.auth.currentSession;
    final token = await identityCaptchaToken(requestCaptcha, action);
    final after = _supabase.auth.currentSession;
    if ((before != null || after != null) && !sameIdentitySession(
        before?.accessToken, before?.user.id, after?.accessToken, after?.user.id)) {
      throw StateError('The authentication session changed.');
    }
    return token;
  }

  Session? get session => _supabase.auth.currentSession;

  Stream<AuthState> get sessionChanges => _supabase.auth.onAuthStateChange;

  void _requireGuestSession(Session expected) {
    final current = _supabase.auth.currentSession;
    if (!sameIdentitySession(expected.accessToken, expected.user.id,
        current?.accessToken, current?.user.id) || current?.user.isAnonymous != true) {
      throw StateError('The guest session changed.');
    }
  }

  /// Start a guest session on an explicitly enabled product.
  Future<Session> signInAsGuest() => _runGuest(() async {
    final proof = requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.signUp);
    if (_supabase.auth.currentSession != null) throw StateError('Sign out before starting a guest session.');
    AuthResponse result;
    try {
      result = await _supabase.auth.signInAnonymously(captchaToken: proof);
    } catch (_) {
      throw StateError('Guest sign-in could not be confirmed.');
    }
    final started = result.session;
    if (started == null || result.user?.id != started.user.id || result.user?.isAnonymous != true) {
      throw StateError('Guest sign-in could not be confirmed.');
    }
    _requireGuestSession(started);
    return started;
  });

  /// Request a verified email conversion while retaining the current guest account ID.
  Future<void> requestGuestConversion(
    Session expected, String email, String password, String confirmation,
  ) => _runGuest(() async {
    final validation = registrationValidation(email, password, confirmation);
    if (validation != null) throw ArgumentError(validation);
    final callback = verificationUrl;
    if (callback == null) throw StateError('A guest verification callback is required.');
    final redirect = validateAuthCallbackUrl(callback);
    _requireGuestSession(expected);
    User? verified;
    try {
      verified = (await _supabase.auth.getUser(expected.accessToken)).user;
    } catch (_) {
      throw StateError('The guest account could not be verified.');
    }
    if (verified?.id != expected.user.id || verified?.isAnonymous != true) {
      throw StateError('The guest account could not be verified.');
    }
    _requireGuestSession(expected);
    User? pending;
    try {
      pending = (await _supabase.auth.updateUser(
        UserAttributes(email: email.trim(), password: password), emailRedirectTo: redirect,
      )).user;
    } catch (_) {
      throw StateError('Guest conversion could not be confirmed as pending.');
    }
    _requireGuestSession(expected);
    if (pending?.id != expected.user.id || pending?.isAnonymous != true ||
        pending?.emailConfirmedAt != null) {
      throw StateError('Guest conversion could not be confirmed as pending.');
    }
  });

  /// The host opens the URL in its browser and owns callback handling.
  Future<String> signInWithSaml() async {
    final configuration = saml;
    if (configuration == null) throw StateError('SAML sign-in is not configured.');
    return _supabase.auth.getSSOSignInUrl(
      providerId: configuration.providerId,
      redirectTo: configuration.redirectTo,
      captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.saml),
    );
  }

  /// The host opens the returned Supabase authorization URL in its browser.
  Future<String> signInWithSocial(IdentitySocialProvider provider) async {
    final configuration = social;
    if (configuration == null || !configuration.providers.contains(provider)) {
      throw StateError('This social sign-in provider is not configured.');
    }
    final response = await _supabase.auth.getOAuthSignInUrl(
      provider: provider.provider,
      redirectTo: configuration.redirectTo,
    );
    return response.url;
  }

  String? get _dedicatedAccountLink {
    final link = accountLinkUrl;
    if (link == null || link == social?.redirectTo || link == verificationUrl ||
        link == recoveryUrl || link == saml?.redirectTo) return null;
    return validateAuthCallbackUrl(link);
  }

  Future<bool> _hasSocialIdentity(Session expected, IdentitySocialProvider provider) async {
    User? user;
    try {
      user = (await _supabase.auth.getUser(expected.accessToken)).user;
    } catch (_) {
      throw StateError('Could not verify connected accounts.');
    }
    final rows = user?.identities;
    if (user?.id != expected.user.id || rows == null || rows.length > 64 ||
        rows.any((row) => row.userId != expected.user.id || row.provider.trim().isEmpty ||
          (row.provider == provider.provider.name && !_socialIdentityId.hasMatch(row.identityId)))) {
      throw StateError('Could not verify connected accounts.');
    }
    return rows.any((row) => row.provider == provider.provider.name);
  }

  /// Start a manually approved link. The host owns the browser and callback.
  Future<({String url, String accountId})> startSocialAccountLink(
    IdentitySocialProvider provider, Session expectedSession,
  ) => _launchSocialAccountLink(provider, expectedSession, verifyBaseline: false);

  Future<({String url, SocialAccountLinkAttempt attempt})> prepareSocialAccountLink(
    IdentitySocialProvider provider, Session expectedSession,
  ) async {
    final started = await _launchSocialAccountLink(provider, expectedSession, verifyBaseline: true);
    return (url: started.url, attempt: SocialAccountLinkAttempt(
      provider, started.accountId, DateTime.now().add(_socialLinkLifetime),
    ));
  }

  /// After the host's normal PKCE exchange. Never exchanges or returns credentials.
  Future<void> confirmSocialAccountLink(
    String callback, SocialAccountLinkAttempt attempt, Session callbackSession,
  ) async {
    final now = DateTime.now();
    final link = _dedicatedAccountLink;
    final parsed = callback.length <= 4096 ? Uri.tryParse(callback) : null;
    Map<String, List<String>>? values;
    try {
      values = parsed?.queryParametersAll;
    } on FormatException {
      throw StateError('Could not verify account linking.');
    }
    final codes = values?['code'];
    if (link == null || !(social?.providers.contains(attempt.provider) ?? false) ||
        !attempt.expiresAt.isAfter(now) || attempt.expiresAt.difference(now) > _socialLinkLifetime ||
        parsed == null || parsed.hasFragment || callback.split('?').first != link ||
        values?.length != 1 || codes == null || codes.length != 1 ||
        codes.single.isEmpty || RegExp(r'\s').hasMatch(codes.single) ||
        callbackSession.user.id != attempt.accountId) {
      throw StateError('Could not verify account linking.');
    }
    void requireSession() {
      final current = _supabase.auth.currentSession;
      if (!sameIdentitySession(callbackSession.accessToken, callbackSession.user.id,
          current?.accessToken, current?.user.id)) {
        throw StateError('The authentication session changed.');
      }
    }
    requireSession();
    final linked = await _hasSocialIdentity(callbackSession, attempt.provider);
    requireSession();
    if (!linked || !attempt.expiresAt.isAfter(DateTime.now())) {
      throw StateError('Could not verify account linking.');
    }
  }

  Future<({String url, String accountId})> _launchSocialAccountLink(
    IdentitySocialProvider provider, Session expectedSession, {required bool verifyBaseline,}
  ) async {
    final configured = accountLinkUrl;
    if (configured == null || !(social?.providers.contains(provider) ?? false)) {
      throw StateError('Account linking is unavailable for this provider.');
    }
    final redirectTo = validateAuthCallbackUrl(configured);
    void requireSession() {
      final current = _supabase.auth.currentSession;
      if (!sameIdentitySession(expectedSession.accessToken, expectedSession.user.id,
          current?.accessToken, current?.user.id)) {
        throw StateError('The authentication session changed.');
      }
    }

    requireSession();
    if (assurance.currentLevel != AuthenticatorAssuranceLevels.aal2) {
      throw StateError('Complete two-step verification before connecting an account.');
    }
    if (verifyBaseline) {
      if (_dedicatedAccountLink == null) throw StateError('Use a dedicated account-link callback.');
      if (await _hasSocialIdentity(expectedSession, provider)) throw StateError('This provider is already connected.');
      requireSession();
    }
    final result = await _supabase.auth.getLinkIdentityUrl(provider.provider, redirectTo: redirectTo);
    requireSession();
    final url = Uri.tryParse(result.url);
    if (result.provider != provider.provider || url == null || url.scheme != 'https' ||
        url.host.isEmpty || url.authority.contains('@') || url.hasFragment) {
      throw StateError('Could not start account linking.');
    }
    return (url: url.toString(), accountId: expectedSession.user.id);
  }

  Future<AuthResponse> signIn(String email, String password) async {
    try {
      return await _supabase.auth.signInWithPassword(
        email: email.trim(),
        password: password,
        captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.signIn),
      );
    } on AuthException catch (error) {
      final status = int.tryParse(error.statusCode ?? '');
      if (status == 429) {
        throw const AuthException('Too many sign-in attempts. Try again later.', statusCode: '429');
      }
      if (status == null || status < 400 || status >= 500) {
        throw const AuthException('Sign-in is temporarily unavailable. Try again later.', statusCode: '503');
      }
      throw const AuthException(
        'Unable to sign in. Check your credentials and email verification.',
        statusCode: '401',
      );
    } catch (_) {
      throw const AuthException('Sign-in is temporarily unavailable. Try again later.', statusCode: '503');
    }
  }

  Future<AuthResponse> register(
    String email,
    String password,
    String confirmation,
  ) {
    final error = registrationValidation(email, password, confirmation);
    if (error != null) throw ArgumentError(error);
    return _submitEmailRegistration(email.trim(), password);
  }

  Future<AuthResponse> _submitEmailRegistration(String email, String password) async {
    try {
      return await _supabase.auth.signUp(
        email: email,
        password: password,
        emailRedirectTo: verificationUrl,
        captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.signUp),
      );
    } on AuthException catch (error) {
      if (error.code == 'user_already_exists' ||
          error.code == 'over_email_send_rate_limit') return AuthResponse();
      if (error.code == 'weak_password' || error is AuthWeakPasswordException) {
        throw const AuthException('Choose a stronger password.', statusCode: '422');
      }
      if (error.statusCode == '429') {
        throw const AuthException('Too many requests. Try again later.', statusCode: '429');
      }
      throw const AuthException('Registration unavailable. Try again later.', statusCode: '503');
    } catch (_) {
      throw const AuthException('Registration unavailable. Try again later.', statusCode: '503');
    }
  }

  Future<AuthResponse> signUpWithPhone(String phone, String password) async =>
      _supabase.auth.signUp(phone: _internationalPhone(phone), password: password,
        captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.signUp));

  Future<AuthResponse> signInWithPhone(String phone, String password) async =>
      _supabase.auth.signInWithPassword(phone: _internationalPhone(phone), password: password,
        captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.signIn));

  Future<void> requestSmsSignIn(String phone) async =>
      _supabase.auth.signInWithOtp(phone: _internationalPhone(phone), shouldCreateUser: false,
        captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.smsCode));

  Future<AuthResponse> verifySmsCode(String phone, String code) =>
      _supabase.auth.verifyOTP(phone: _internationalPhone(phone), token: _smsCode(code), type: OtpType.sms);

  /// Read-only inventory from Auth for the same active session.
  Future<List<ConnectedAccountProvider>> listConnectedAccounts({
    Session? expectedSession,
  }) async {
    final captured = _supabase.auth.currentSession;
    final expected = expectedSession ?? captured;
    if (captured == null || !sameIdentitySession(
        expected?.accessToken, expected?.user.id, captured.accessToken,
        captured.user.id)) {
      throw StateError('The authentication session changed.');
    }
    User? user;
    try {
      user = (await _supabase.auth.getUser(captured.accessToken)).user;
    } catch (_) {
      // A provider error cannot be reported as an empty inventory.
    }
    final current = _supabase.auth.currentSession;
    if (!sameIdentitySession(captured.accessToken, captured.user.id,
        current?.accessToken, current?.user.id)) {
      throw StateError('The authentication session changed.');
    }
    final rows = user?.identities;
    if (user?.id != captured.user.id || rows == null || rows.length > 64) {
      throw StateError('Could not verify connected accounts.');
    }
    final present = <ConnectedAccountProvider>{};
    for (final row in rows) {
      if (row.userId != captured.user.id || row.provider.trim().isEmpty) {
        throw StateError('Could not verify connected accounts.');
      }
      present.add(switch (row.provider) {
        'email' => ConnectedAccountProvider.email,
        'phone' => ConnectedAccountProvider.phone,
        'google' => ConnectedAccountProvider.google,
        'apple' => ConnectedAccountProvider.apple,
        'facebook' => ConnectedAccountProvider.facebook,
        _ => ConnectedAccountProvider.other,
      });
    }
    return List<ConnectedAccountProvider>.unmodifiable(
      ConnectedAccountProvider.values.where(present.contains),
    );
  }

  /// Ask Supabase to send email-change instructions. A successful request
  /// is pending; only the configured provider can complete confirmation.
  Future<void> requestEmailChange(String value) async {
    final email = value.trim();
    if (email.length > 254 || !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)) {
      throw ArgumentError('Enter a valid new email address.');
    }
    final configured = verificationUrl;
    if (configured == null) throw StateError('Email change verification is not configured.');
    final redirect = validateAuthCallbackUrl(configured);
    final started = session;
    if (started == null) throw StateError('Sign in again to request an email change.');
    if (!sameIdentitySession(started.accessToken, started.user.id,
        started.accessToken, started.user.id)) {
      throw StateError('The authentication session changed.');
    }
    final previousEmail = (started.user.email ?? '').toLowerCase();
    if (email.toLowerCase() == previousEmail) {
      throw ArgumentError('Enter a different email address.');
    }
    late final UserResponse response;
    try {
      response = await _supabase.auth.updateUser(UserAttributes(email: email),
        emailRedirectTo: redirect);
    } catch (_) {
      throw StateError('Could not request the email change. Please retry.');
    }
    final current = session;
    if (!sameIdentitySession(started.accessToken, started.user.id,
        current?.accessToken, current?.user.id)) {
      throw StateError('The authentication session changed.');
    }
    if (response.user?.id != started.user.id ||
        (response.user?.email ?? '').toLowerCase() != previousEmail ||
        (current?.user.email ?? '').toLowerCase() != previousEmail) {
      throw StateError('Could not verify that the email change is pending confirmation.');
    }
  }

  /// Ask Supabase to verify a phone number for the current account.
  Future<Future<AuthResponse> Function(String)> requestPhoneVerification(
    String phoneNumber,
  ) async {
    final phone = _internationalPhone(phoneNumber);
    final started = session;
    if (started == null) throw StateError('Sign in to verify a phone number.');
    bool isCurrent(Session expected) {
      final current = session;
      return sameIdentitySession(expected.accessToken, expected.user.id,
        current?.accessToken, current?.user.id);
    }
    if (!isCurrent(started)) throw StateError('The authentication session changed.');
    final digits = phone.substring(1);
    final plus = RegExp(r'^\+');
    if (started.user.phone?.replaceFirst(plus, '') == digits) {
      throw ArgumentError('Enter a different phone number.');
    }
    await _supabase.auth.updateUser(UserAttributes(phone: phone));
    if (!isCurrent(started)) throw StateError('The authentication session changed.');

    var verifying = false;
    var completed = false;
    Future<AuthResponse> verify(String token) async {
      try {
        final result = await _supabase.auth.verifyOTP(
          phone: phone, token: token, type: OtpType.phoneChange,
        );
        final confirmedSession = result.session;
        final confirmedUser = result.user;
        if (confirmedSession == null && confirmedUser == null) {
          if (!isCurrent(started)) throw StateError('The authentication session changed.');
          return result;
        }
        if (confirmedSession == null || confirmedUser == null ||
            confirmedUser.id != started.user.id || confirmedSession.user.id != started.user.id ||
            confirmedUser.phone?.replaceFirst(plus, '') != digits ||
            DateTime.tryParse(confirmedUser.phoneConfirmedAt ?? '') == null ||
            !isCurrent(confirmedSession)) {
          throw StateError('The requested phone change was not confirmed.');
        }
        completed = true;
        return result;
      } finally {
        verifying = false;
      }
    }

    return (String code) {
      final token = _smsCode(code);
      if (completed) throw StateError('Phone verification is already completed.');
      if (verifying) throw StateError('Phone verification is already in progress.');
      if (!isCurrent(started)) throw StateError('The authentication session changed.');
      verifying = true;
      return verify(token);
    };
  }

  Future<ResendResponse> resendVerification(String email) async {
    return _supabase.auth.resend(
      type: OtpType.signup,
      email: email.trim(),
      emailRedirectTo: verificationUrl,
      captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.resendVerification),
    );
  }

  Future<void> requestRecovery(String email) async {
    return _supabase.auth.resetPasswordForEmail(
      email.trim(),
      redirectTo: recoveryUrl,
      captchaToken: requestCaptcha == null ? null : await _captcha(IdentityCaptchaAction.passwordRecovery),
    );
  }

  Future<AuthSessionUrlResponse> exchangeCallbackCode(String code) {
    if (code.trim().isEmpty) {
      throw ArgumentError('Missing authentication callback code.');
    }
    return _supabase.auth.exchangeCodeForSession(code);
  }

  Future<AuthResponse> verifyEmailLink(
    String tokenHash, {
    required bool recovery,
  }) {
    if (tokenHash.trim().isEmpty) {
      throw ArgumentError('Missing email verification token.');
    }
    return _supabase.auth.verifyOTP(
      tokenHash: tokenHash,
      type: recovery ? OtpType.recovery : OtpType.signup,
    );
  }

  Future<User> verifyAccessToken(String accessToken) async {
    if (accessToken.trim().isEmpty) throw ArgumentError('Missing access token.');
    final result = await _supabase.auth.getUser(accessToken);
    final user = result.user;
    if (user == null) throw StateError('Unable to verify the session user.');
    return user;
  }

  /// Bind the retryable operation to the active provider recovery event.
  NativeRecoveryCompletion beginRecovery(AuthState recovery) {
    final confirmedSession = recovery.session;
    bool matchesRecoverySession() {
      final current = session;
      return sameIdentitySession(
        confirmedSession?.accessToken,
        confirmedSession?.user.id,
        current?.accessToken,
        current?.user.id,
      );
    }

    if (recovery.event != AuthChangeEvent.passwordRecovery ||
        !matchesRecoverySession()) {
      throw StateError('A current password recovery session is required.');
    }
    return NativeRecoveryCompletion(
      isCurrent: matchesRecoverySession,
      updatePassword: (password) async {
        await _supabase.auth.updateUser(UserAttributes(password: password));
      },
      signOut: () => _supabase.auth.signOut(scope: SignOutScope.global),
    );
  }

  /// Complete recovery using the event emitted by the product's Auth client.
  /// Hosts needing a safe sign-out retry can retain [beginRecovery]'s result.
  Future<void> completeRecovery(
    AuthState recovery,
    String password,
    String confirmation,
  ) async => beginRecovery(recovery).complete(
    password: password,
    confirmation: confirmation,
  );

  AuthMFAGetAuthenticatorAssuranceLevelResponse get assurance =>
      _supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  Future<AuthMFAListFactorsResponse> listFactors() =>
      _supabase.auth.mfa.listFactors();

  Future<AuthMFAEnrollResponse> enrollTotp(String friendlyName) =>
      _supabase.auth.mfa.enroll(
        factorType: FactorType.totp,
        friendlyName: friendlyName,
      );

  void _requireSmsSession(Session expected) {
    if (!enableSmsMfa) throw StateError('SMS verification is unavailable.');
    final active = session;
    if (active == null || active.user.isAnonymous || !sameIdentitySession(
        expected.accessToken, expected.user.id, active.accessToken, active.user.id)) {
      throw StateError('The authentication session changed.');
    }
  }

  /// Enroll an optional customer SMS factor with the configured Auth provider.
  Future<String> enrollSmsMfa(Session expected, String phone) async {
    _requireSmsSession(expected);
    final result = await _supabase.auth.mfa.enroll(
      factorType: FactorType.phone, phone: _internationalPhone(phone),
    );
    _requireSmsSession(expected);
    if (result.type != FactorType.phone || !_socialIdentityId.hasMatch(result.id)) {
      throw StateError('Unable to start SMS enrollment.');
    }
    return result.id;
  }

  /// Send one SMS and return an expiring, single-submission verifier.
  Future<Future<void> Function(String)> requestSmsMfaChallenge(Session expected, String factorId) async {
    _requireSmsSession(expected);
    if (!_socialIdentityId.hasMatch(factorId)) throw ArgumentError('The SMS factor is unavailable.');
    final user = (await _supabase.auth.getUser(expected.accessToken)).user;
    if (user == null || user.id != expected.user.id || user.isAnonymous ||
        user.factors?.any((factor) => factor.id == factorId && factor.factorType == FactorType.phone) != true) {
      throw StateError('The SMS factor is unavailable.');
    }
    _requireSmsSession(expected);
    final challenge = await _supabase.auth.mfa.challenge(factorId: factorId, channel: OtpChannel.sms);
    _requireSmsSession(expected);
    if (!_socialIdentityId.hasMatch(challenge.id)) throw StateError('Unable to request an SMS challenge.');
    var submitted = false;
    return (String value) async {
      final code = _smsCode(value);
      if (submitted || !DateTime.now().isBefore(challenge.expiresAt)) {
        throw StateError('Request a new SMS challenge.');
      }
      submitted = true;
      _requireSmsSession(expected);
      await _supabase.auth.mfa.verify(factorId: factorId, challengeId: challenge.id, code: code);
      _requireSmsSession(expected);
    };
  }

  Future<AuthMFAVerifyResponse> verifyTotp(String factorId, String code) =>
      _supabase.auth.mfa.challengeAndVerify(
        factorId: factorId,
        code: code.trim(),
      );

  Future<void> signOut() => _supabase.auth.signOut();
}
