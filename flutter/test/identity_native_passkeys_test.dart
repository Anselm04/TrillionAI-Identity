import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:passkeys_platform_interface/types/types.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

class _FixtureAuthenticator implements PasskeyAuthenticatorInterface {
  _FixtureAuthenticator(this._authenticate, {this.registerFixture});

  final Future<RegisterResponseType> Function(RegisterRequestType request)? registerFixture;

  final Future<AuthenticateResponseType> Function(
      AuthenticateRequestType request) _authenticate;

  @override
  Future<AuthenticateResponseType> authenticate(AuthenticateRequestType request) =>
      _authenticate(request);

  @override
  Future<RegisterResponseType> register(RegisterRequestType request) async {
    final register = registerFixture;
    if (register == null) throw StateError('Unexpected synthetic enrollment.');
    return register(request);
  }

  @override
  Future<void> signalUnknownCredential(SignalUnknownCredentialRequestType request) async {}

  @override
  Future<void> signalAllAcceptedCredentials(SignalAllAcceptedCredentialsRequestType request) async {}
}

const _assertion = AuthenticateResponseType(
  id: 'device-fixture',
  rawId: 'ZGV2aWNl',
  clientDataJSON: 'Zml4dHVyZQ',
  authenticatorData: 'Zml4dHVyZQ',
  signature: 'Zml4dHVyZQ',
  userHandle: '',
);

final _fixtureUser = <String, dynamic>{
  'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'aud': 'authenticated',
  'created_at': '2026-12-04T00:00:00Z',
  'email': 'native-fixture@example.invalid',
  'app_metadata': <String, dynamic>{},
};

String _sessionJson() {
  final payload = base64Url.encode(utf8.encode(jsonEncode({
    'session_id': 'e652e70c-d543-4222-a4fd-c68869ed6150',
    'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
  }))).replaceAll('=', '');
  return jsonEncode({
    'access_token': 'e30.$payload.fixture',
    'token_type': 'bearer',
    'refresh_token': 'fixture-not-a-credential',
    'user': _fixtureUser,
  });
}

http.Response _json(String body) =>
    http.Response(body, 200, headers: {'content-type': 'application/json'});

http.Response _options() => _json(jsonEncode({
  'challenge_id': 'provider-fixture',
  'expires_at': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 60,
  'options': {
    'challenge': 'Zml4dHVyZQ',
    'rpId': 'identity.example',
    'userVerification': 'required',
  },
}));

void main() {
  test('native passkey sign-in uses the injected platform and existing provider session', () async {
    final paths = <String>[];
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        paths.add(request.url.path);
        if (request.url.path.endsWith('/options')) return _options();
        expect(request.url.path, '/auth/v1/passkeys/authentication/verify');
        expect(jsonDecode(request.body)['challenge_id'], 'provider-fixture');
        return _json(_sessionJson());
      }),
    );
    addTearDown(provider.dispose);
    final adapter = IdentityNativePasskeys(
      supabase: provider,
      authenticator: _FixtureAuthenticator((request) async {
        expect(request.relyingPartyId, 'identity.example');
        expect(request.challenge, 'Zml4dHVyZQ');
        return _assertion;
      }),
    );
    final signedIn = await adapter.signIn(isCurrent: () => true);
    expect(signedIn.session?.user.id, _fixtureUser['id']);
    expect(provider.auth.currentSession?.accessToken, signedIn.session?.accessToken);
    expect(paths, ['/auth/v1/passkeys/authentication/options', '/auth/v1/passkeys/authentication/verify']);
    await expectLater(adapter.signIn(isCurrent: () => true), throwsA(isA<AuthException>()));
    expect(paths.length, 2, reason: 'never replace an existing session');
  });

  test('native passkey suppresses provider verification if the prompt context ends', () async {
    final paths = <String>[];
    final started = Completer<void>();
    final completion = Completer<AuthenticateResponseType>();
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        paths.add(request.url.path);
        expect(request.url.path, '/auth/v1/passkeys/authentication/options');
        return _options();
      }),
    );
    addTearDown(provider.dispose);
    var current = true;
    final adapter = IdentityNativePasskeys(
      supabase: provider,
      authenticator: _FixtureAuthenticator((request) {
        started.complete();
        return completion.future;
      }),
    );
    final pending = adapter.signIn(isCurrent: () => current);
    final expectedFailure = expectLater(pending, throwsA(
      isA<AuthException>().having((error) => error.message, 'message', 'The sign-in context changed.'),
    ));
    await started.future;
    await expectLater(adapter.signIn(isCurrent: () => current), throwsA(isA<AuthException>()));
    current = false;
    completion.complete(_assertion);
    await expectedFailure;
    expect(provider.auth.currentSession, isNull);
    expect(paths, ['/auth/v1/passkeys/authentication/options']);
  });
  test('native enrollment uses only the captured session and confirmed provider result', () async {
    final paths = <String>[];
    final initialSession = _sessionJson();
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        paths.add(request.url.path);
        final token = jsonDecode(initialSession)['access_token'] as String;
        expect(request.headers['authorization'], 'Bearer $token');
        if (request.url.path.endsWith('/options')) {
          return _json(jsonEncode({
            'challenge_id': 'enrollment-fixture',
            'expires_at': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 60,
            'options': {
              'challenge': 'Zml4dHVyZQ',
              'rp': {'id': 'identity.example', 'name': 'Disposable fixture'},
              'user': {'id': 'Zml4dHVyZQ', 'name': 'fixture', 'displayName': 'Fixture'},
            },
          }));
        }
        expect(request.url.path, '/auth/v1/passkeys/registration/verify');
        expect(jsonDecode(request.body)['challenge_id'], 'enrollment-fixture');
        return _json(jsonEncode({
          'id': 'enrolled-fixture',
          'created_at': '2026-12-04T00:00:00Z',
        }));
      }),
    );
    addTearDown(provider.dispose);
    await provider.auth.recoverSession(initialSession);
    final expected = provider.auth.currentSession!;
    final adapter = IdentityNativePasskeys(
      supabase: provider,
      authenticator: _FixtureAuthenticator(
        (_) async => throw StateError('Unexpected fixture sign-in.'),
        registerFixture: (request) async {
          expect(request.challenge, 'Zml4dHVyZQ');
          return const RegisterResponseType(
            id: 'device-fixture',
            rawId: 'Zml4dHVyZQ',
            clientDataJSON: 'Zml4dHVyZQ',
            attestationObject: 'Zml4dHVyZQ',
            transports: ['internal'],
          );
        },
      ),
    );
    await expectLater(adapter.enroll(expected: expected, isCurrent: () => false),
        throwsA(isA<AuthException>()));
    expect(paths, isEmpty);
    await adapter.enroll(expected: expected, isCurrent: () => true);
    expect(paths, ['/auth/v1/passkeys/registration/options', '/auth/v1/passkeys/registration/verify']);
    expect(provider.auth.currentSession?.accessToken, expected.accessToken);
  });

}
