// This opt-in adapter uses the locked Supabase Flutter passkey extension.
// ignore_for_file: experimental_member_use

import 'package:passkeys_platform_interface/passkey_authenticator_interface.dart';
import 'package:passkeys_platform_interface/types/types.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'identity_captcha.dart';
import 'session_continuity.dart';

export 'package:passkeys_platform_interface/passkey_authenticator_interface.dart'
    show PasskeyAuthenticatorInterface;

/// Uses the host's already configured Supabase client and platform
/// authenticator. A host keeps one adapter and serializes its other sign-in
/// actions with the same UI intent. This does not configure an OS association
/// or replace privileged TOTP.
class IdentityNativePasskeys {
  IdentityNativePasskeys({
    required SupabaseClient supabase,
    required PasskeyAuthenticatorInterface authenticator,
    this.requestCaptcha,
  })  : _auth = supabase.auth,
        _authenticator = authenticator;

  final GoTrueClient _auth;
  final PasskeyAuthenticatorInterface _authenticator;
  final RequestIdentityCaptcha? requestCaptcha;
  bool _pending = false;

  Future<T> _run<T>(Future<T> Function() action) async {
    if (_pending) {
      throw const AuthException('A passkey prompt is already in progress.');
    }
    _pending = true;
    try {
      return await action();
    } on _PasskeyContextChanged {
      throw const AuthException('The sign-in context changed.');
    } catch (_) {
      throw const AuthException('Could not complete the passkey request.');
    } finally {
      _pending = false;
    }
  }

  bool _same(Session expected, Session? current) => sameIdentitySession(
        expected.accessToken,
        expected.user.id,
        current?.accessToken,
        current?.user.id,
      );

  Future<void> enroll({
    required Session expected,
    required bool Function() isCurrent,
  }) =>
      _run(() async {
        bool canContinue() =>
            isCurrent() && !expected.user.isAnonymous &&
            _same(expected, _auth.currentSession);
        _require(canContinue);
        await _auth.registerPasskey(
          _ContextBoundAuthenticator(_authenticator, canContinue),
        );
        // The provider owns enrollment. Never report it to a new session.
        _require(canContinue);
      });

  Future<AuthResponse> signIn({
    required bool Function() isCurrent,
    String? captchaToken,
  }) =>
      _run(() async {
        bool canContinue() => isCurrent() && _auth.currentSession == null;
        _require(canContinue);
        final proof = requestCaptcha == null ? captchaToken :
            await identityCaptchaToken(requestCaptcha, IdentityCaptchaAction.passkey);
        _require(canContinue);
        final response = await _auth.signInWithPasskey(
          _ContextBoundAuthenticator(_authenticator, canContinue),
          captchaToken: proof,
        );
        final session = response.session;
        if (session == null || !_same(session, _auth.currentSession)) {
          throw const _PasskeyContextChanged();
        }
        return response;
      });
}

class _PasskeyContextChanged implements Exception {
  const _PasskeyContextChanged();
}

void _require(bool Function() current) {
  if (!current()) throw const _PasskeyContextChanged();
}

/// Recheck route/session context after the platform UI and before the SDK
/// sends its verification request. An already-sent request is not cancelable.
class _ContextBoundAuthenticator implements PasskeyAuthenticatorInterface {
  const _ContextBoundAuthenticator(this._underlying, this._current);
  final PasskeyAuthenticatorInterface _underlying;
  final bool Function() _current;

  @override
  Future<RegisterResponseType> register(RegisterRequestType request) async {
    _require(_current);
    final result = await _underlying.register(request);
    _require(_current);
    return result;
  }

  @override
  Future<AuthenticateResponseType> authenticate(
      AuthenticateRequestType request) async {
    _require(_current);
    final result = await _underlying.authenticate(request);
    _require(_current);
    return result;
  }

  @override
  Future<void> signalUnknownCredential(
      SignalUnknownCredentialRequestType request) =>
      _underlying.signalUnknownCredential(request);

  @override
  Future<void> signalAllAcceptedCredentials(
      SignalAllAcceptedCredentialsRequestType request) =>
      _underlying.signalAllAcceptedCredentials(request);
}
