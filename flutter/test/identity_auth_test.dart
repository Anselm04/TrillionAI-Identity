import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

import 'password_grant_http_client_test.dart' show FixturePkceStore;

void main() {
  test('optional SMS MFA verifies the captured phone-factor challenge once', () async {
    const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const sessionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const factorId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const challengeId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const timestamp = '2026-12-05T12:00:00Z';
    final calls = <String>[];
    final until = DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600;
    final claims = base64Url.encode(utf8.encode(jsonEncode({
      'session_id': sessionId, 'exp': until,
    }))).replaceAll('=', '');
    final user = {
      'id': accountId, 'aud': 'authenticated', 'created_at': timestamp,
      'app_metadata': <String, dynamic>{}, 'factors': [
        {'id': factorId, 'factor_type': 'phone', 'status': 'unverified',
          'created_at': timestamp, 'updated_at': timestamp},
      ],
    };
    final tokens = {'access_token': 'e30.$claims.fixture', 'token_type': 'bearer',
      'expires_in': 3600, 'refresh_token': 'fixture', 'user': user};
    final provider = SupabaseClient('https://identity.example', 'fixture-public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit, autoRefreshToken: false),
      httpClient: MockClient((request) async {
        final path = request.url.path;
        calls.add('${request.method} $path');
        final Object body;
        switch (path) {
          case '/auth/v1/user': body = user;
          case '/auth/v1/factors':
            expect(jsonDecode(request.body)['phone'], '+15551234567');
            body = {'id': factorId, 'type': 'phone'};
          case '/auth/v1/factors/$factorId/challenge':
            expect(jsonDecode(request.body), {'channel': 'sms'});
            body = {'id': challengeId, 'expires_at': until};
          case '/auth/v1/factors/$factorId/verify':
            expect(jsonDecode(request.body), {'challenge_id': challengeId, 'code': '123456'});
            body = tokens;
          default: throw StateError('Unexpected provider request');
        }
        return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});
      }));
    addTearDown(provider.dispose);
    final session = (await provider.auth.recoverSession(jsonEncode(tokens))).session!;
    await expectLater(IdentityAuth(supabase: provider).enrollSmsMfa(session, '+15551234567'), throwsStateError);
    expect(calls, isEmpty);
    final identity = IdentityAuth(supabase: provider, enableSmsMfa: true);
    expect(await identity.enrollSmsMfa(session, '+15551234567'), factorId);
    final confirm = await identity.requestSmsMfaChallenge(session, factorId);
    await confirm('123456');
    await expectLater(confirm('123456'), throwsStateError);
    expect(calls, ['POST /auth/v1/factors', 'GET /auth/v1/user',
      'POST /auth/v1/factors/$factorId/challenge', 'POST /auth/v1/factors/$factorId/verify']);
  });

  test('guest signup is opt-in and conversion remains pending for the same account', () async {
    const callback = 'https://product.example/verified';
    const password = 'a valid guest password';
    final calls = <String>[];
    final guest = {
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aud': 'authenticated',
      'created_at': '2026-12-05T12:00:00Z', 'is_anonymous': true,
      'app_metadata': <String, dynamic>{}, 'user_metadata': <String, dynamic>{},
    };
    final claims = base64Url.encode(utf8.encode(jsonEncode({
      'session_id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
    }))).replaceAll('=', '');
    final bearer = 'e30.$claims.fixture';
    final provider = SupabaseClient('https://identity.example', 'fixture-public-key',
      authOptions: AuthClientOptions(authFlowType: AuthFlowType.pkce,
        pkceAsyncStorage: FixturePkceStore(), autoRefreshToken: false),
      httpClient: MockClient((request) async {
        calls.add('${request.method} ${request.url.path}');
        Object response = guest;
        if (request.url.path == '/auth/v1/signup') {
          expect(jsonDecode(request.body)['gotrue_meta_security']['captcha_token'], 'host-proof');
          response = {'access_token': bearer, 'token_type': 'bearer', 'refresh_token': 'fixture', 'user': guest};
        } else {
          expect(request.headers['authorization'], 'Bearer $bearer');
          if (request.method == 'PUT') {
            expect(request.url.queryParameters['redirect_to'], callback);
            expect(jsonDecode(request.body)['email'], 'guest@example.com');
            expect(jsonDecode(request.body)['password'], password);
            expect(jsonDecode(request.body)['code_challenge_method'], 's256');
          }
        }
        return http.Response(jsonEncode(response), 200, headers: {'content-type': 'application/json'});
      }));
    addTearDown(provider.dispose);
    await expectLater(IdentityAuth(supabase: provider).signInAsGuest(), throwsStateError);
    expect(calls, isEmpty);
    final identity = IdentityAuth(supabase: provider, enableGuestAccounts: true,
      verificationUrl: callback, requestCaptcha: (action) async {
        expect(action, IdentityCaptchaAction.signUp);
        return 'host-proof';
      });
    final session = await identity.signInAsGuest();
    expect(session.user.isAnonymous, isTrue);
    await expectLater(identity.signInAsGuest(), throwsStateError);
    await identity.requestGuestConversion(session, ' guest@example.com ', password, password);
    expect(calls, ['POST /auth/v1/signup', 'GET /auth/v1/user', 'PUT /auth/v1/user']);
  });

  test('manual linking is opt-in and uses the selected AAL2 account and callback', () async {
    const providerUrl = 'https://identity.example';
    const linkCallback = 'https://product.example/link';
    var requests = 0;
    final provider = SupabaseClient(providerUrl, 'fixture-public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit, autoRefreshToken: false),
      httpClient: MockClient((request) async {
        requests++;
        expect(request.method, 'GET');
        expect(request.url.path, '/auth/v1/user/identities/authorize');
        expect(request.url.queryParameters['provider'], 'google');
        expect(request.url.queryParameters['redirect_to'], linkCallback);
        expect(request.headers['authorization'], startsWith('Bearer e30.'));
        return http.Response('{"url":"https://accounts.example.test/authorize"}', 200,
          headers: {'content-type': 'application/json'});
      }));
    addTearDown(provider.dispose);

    Future<Session> session(String aal) async {
      final claims = base64Url.encode(utf8.encode(jsonEncode({
        'aal': aal, 'session_id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
      }))).replaceAll('=', '');
      final response = await provider.auth.recoverSession(jsonEncode({
        'access_token': 'e30.$claims.fixture', 'token_type': 'bearer',
        'refresh_token': 'fixture-only', 'user': {
          'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'aud': 'authenticated', 'created_at': '2026-12-05T12:00:00Z',
          'app_metadata': <String, dynamic>{},
        },
      }));
      return response.session!;
    }

    final identity = IdentityAuth(supabase: provider, accountLinkUrl: linkCallback,
      social: SocialSignInConfiguration(providers: {IdentitySocialProvider.google},
        redirectTo: 'https://product.example/sign-in'));
    final aal1 = await session('aal1');
    await expectLater(identity.startSocialAccountLink(IdentitySocialProvider.google, aal1), throwsStateError);
    expect(requests, 0);
    final aal2 = await session('aal2');
    final result = await identity.startSocialAccountLink(IdentitySocialProvider.google, aal2);
    expect(result.url, 'https://accounts.example.test/authorize');
    expect(result.accountId, aal2.user.id);
    expect(requests, 1);
  });

  test('prepared social linking confirms the same account and new provider', () async {
    const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const otherId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const linkCallback = 'https://product.example/link';
    const returned = '$linkCallback?code=fixture';
    var currentUid = accountId;
    var linked = false;
    var reads = 0;
    var launches = 0;
    final provider = SupabaseClient('https://identity.example', 'fixture-public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit, autoRefreshToken: false),
      httpClient: MockClient((request) async {
        if (request.url.path == '/auth/v1/user/identities/authorize') {
          launches++;
          return http.Response('{"url":"https://accounts.example.test/authorize"}', 200,
            headers: {'content-type': 'application/json'});
        }
        expect(request.url.path, '/auth/v1/user');
        reads++;
        return http.Response(jsonEncode({
          'id': currentUid, 'aud': 'authenticated', 'created_at': '2026-12-05T12:00:00Z',
          'app_metadata': <String, dynamic>{},
          'identities': [
            if (linked) {'id': 'provider-fixture', 'identity_id': 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              'provider': 'google', 'user_id': currentUid},
          ],
        }), 200, headers: {'content-type': 'application/json'});
      }));
    addTearDown(provider.dispose);
    final claims = base64Url.encode(utf8.encode(jsonEncode({
      'aal': 'aal2', 'session_id': 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
    }))).replaceAll('=', '');
    final restored = await provider.auth.recoverSession(jsonEncode({
      'access_token': 'e30.$claims.fixture', 'token_type': 'bearer',
      'refresh_token': 'fixture-only', 'user': {
        'id': accountId, 'aud': 'authenticated', 'created_at': '2026-12-05T12:00:00Z',
        'app_metadata': <String, dynamic>{},
      },
    }));
    final session = restored.session!;
    final identity = IdentityAuth(supabase: provider, accountLinkUrl: linkCallback,
      social: SocialSignInConfiguration(providers: {IdentitySocialProvider.google},
        redirectTo: 'https://product.example/sign-in'));
    final started = await identity.prepareSocialAccountLink(IdentitySocialProvider.google, session);
    expect(started.attempt.accountId, accountId);
    expect(started.url, 'https://accounts.example.test/authorize');
    expect(reads, 1);
    expect(launches, 1);
    await expectLater(identity.confirmSocialAccountLink(
      '$linkCallback?code=first&code=second', started.attempt, session), throwsStateError);
    await expectLater(identity.confirmSocialAccountLink(
      'https://another.example/link?code=fixture', started.attempt, session), throwsStateError);
    expect(reads, 1);
    await expectLater(identity.confirmSocialAccountLink(returned, started.attempt, session), throwsStateError);
    linked = true;
    await identity.confirmSocialAccountLink(returned, started.attempt, session);
    await expectLater(identity.prepareSocialAccountLink(IdentitySocialProvider.google, session), throwsStateError);
    expect(launches, 1);
    currentUid = otherId;
    await expectLater(identity.confirmSocialAccountLink(returned, started.attempt, session), throwsStateError);
  });

  test('uses a fresh host challenge for each configured Auth request', () async {
    final actions = <IdentityCaptchaAction>[];
    final requests = <String>[];
    var reject = false;
    final provider = SupabaseClient('https://identity.example', 'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((request) async {
        requests.add(request.url.path);
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['gotrue_meta_security'], {'captcha_token': 'fixture-${requests.length}'});
        return http.Response('{}', 200, headers: {'content-type': 'application/json'});
      }));
    addTearDown(provider.dispose);
    final identity = IdentityAuth(
      supabase: provider,
      requestCaptcha: (action) async {
        actions.add(action);
        if (reject) return ' ';
        return 'fixture-${actions.length}';
      },
    );
    await identity.requestRecovery('person@example.com');
    await identity.resendVerification('person@example.com');
    await identity.requestSmsSignIn('+15551234567');
    expect(actions, [
      IdentityCaptchaAction.passwordRecovery,
      IdentityCaptchaAction.resendVerification,
      IdentityCaptchaAction.smsCode,
    ]);
    expect(requests, ['/auth/v1/recover', '/auth/v1/resend', '/auth/v1/otp']);
    reject = true;
    await expectLater(identity.requestRecovery('person@example.com'), throwsStateError);
    expect(requests, hasLength(3));
  });

  test('requests verification without replacing the current email in the SDK', () async {
    const callback = 'https://product.example/verified';
    const user = {
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aud': 'authenticated', 'created_at': '2026-01-01T00:00:00Z',
      'email': 'current@example.test', 'app_metadata': <String, dynamic>{},
    };
    final claims = base64Url.encode(utf8.encode(jsonEncode({
      'session_id': 'e652e70c-d543-4222-a4fd-c68869ed6150',
      'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
    }))).replaceAll('=', '');
    final token = 'e30.$claims.fixture';
    var calls = 0;
    var outcome = 'pending';
    final provider = SupabaseClient('https://identity.example', 'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((request) async {
        calls++;
        expect(request.method, 'PUT');
        expect(request.url.path, '/auth/v1/user');
        expect(request.url.queryParameters['redirect_to'], callback);
        expect(request.headers['authorization'], 'Bearer $token');
        expect(jsonDecode(request.body), {
          'email': 'next@example.test',
          'code_challenge': null, 'code_challenge_method': null,
        });
        if (outcome == 'denied') {
          return http.Response('{"msg":"private provider detail"}', 503,
            headers: {'content-type': 'application/json'});
        }
        final result = {...user, if (outcome == 'unexpected') 'email': 'next@example.test'};
        return http.Response(jsonEncode(result), 200,
          headers: {'content-type': 'application/json'});
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider, verificationUrl: callback);
    await expectLater(auth.requestEmailChange('next@example.test'), throwsStateError);
    await provider.auth.recoverSession(jsonEncode({
      'access_token': token, 'token_type': 'bearer',
      'refresh_token': 'test-refresh-token', 'user': user,
    }));
    for (final invalid in ['not an email', 'CURRENT@example.test']) {
      await expectLater(auth.requestEmailChange(invalid), throwsArgumentError);
    }
    final invalidCallback = IdentityAuth(supabase: provider,
      verificationUrl: '$callback?other=route');
    await expectLater(invalidCallback.requestEmailChange('next@example.test'), throwsArgumentError);
    expect(calls, 0);

    await auth.requestEmailChange('   next@example.test   ');
    expect(provider.auth.currentUser?.email, 'current@example.test');
    expect(calls, 1);

    outcome = 'denied';
    await expectLater(auth.requestEmailChange('next@example.test'), throwsA(
      isA<StateError>().having((error) => error.message, 'message',
        'Could not request the email change. Please retry.')));
    outcome = 'unexpected';
    await expectLater(auth.requestEmailChange('next@example.test'), throwsA(
      isA<StateError>().having((error) => error.message, 'message',
        contains('pending confirmation'))));
    expect(calls, 3);
  });


  test('builds social sign-in URLs only for enabled providers', () async {
    const callback = 'https://product.example/social/callback';
    final provider = SupabaseClient('https://identity.example', 'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((_) async => fail('URL construction must be local')));
    addTearDown(provider.dispose);

    await expectLater(
      IdentityAuth(supabase: provider).signInWithSocial(IdentitySocialProvider.google),
      throwsStateError);
    expect(() => SocialSignInConfiguration(providers: {IdentitySocialProvider.google},
      redirectTo: 'https://product.example/wildcard/*'), throwsArgumentError);

    final enabled = {IdentitySocialProvider.google, IdentitySocialProvider.facebook};
    final auth = IdentityAuth(supabase: provider, social: SocialSignInConfiguration(
      providers: enabled, redirectTo: callback));
    enabled.add(IdentitySocialProvider.apple);
    await expectLater(auth.signInWithSocial(IdentitySocialProvider.apple), throwsStateError);
    for (final selected in [IdentitySocialProvider.google, IdentitySocialProvider.facebook]) {
      final url = Uri.parse(await auth.signInWithSocial(selected));
      expect(url.origin, 'https://identity.example');
      expect(url.path, '/auth/v1/authorize');
      expect(url.queryParameters, {'provider': selected.name, 'redirect_to': callback});
    }
  });

  test('starts SAML with the configured provider and callback', () async {
    const providerId = '10a93949-13ea-46bf-a422-19df6ce911ef';
    const redirectTo = 'https://product.example/sso/callback';
    const ssoUrl = 'https://idp.example/login';
    var requests = 0;
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((request) async {
        requests++;
        expect(request.method, 'POST');
        expect(request.url.path, '/auth/v1/sso');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['provider_id'], providerId);
        expect(body['redirect_to'], redirectTo);
        expect(body['domain'], isNull);
        expect(body['skip_http_redirect'], isTrue);
        return http.Response(jsonEncode({'url': ssoUrl}), 200,
          headers: {'content-type': 'application/json'});
      }),
    );
    addTearDown(provider.dispose);

    await expectLater(IdentityAuth(supabase: provider).signInWithSaml(),
      throwsStateError);
    expect(() => SamlSignInConfiguration(providerId: 'invalid',
      redirectTo: redirectTo), throwsArgumentError);
    expect(() => SamlSignInConfiguration(providerId: providerId,
      redirectTo: 'https://product.example/callback?next=x'), throwsArgumentError);
    expect(requests, 0);
    final auth = IdentityAuth(supabase: provider,
      saml: SamlSignInConfiguration(providerId: providerId, redirectTo: redirectTo));
    expect(await auth.signInWithSaml(), ssoUrl);
    expect(requests, 1);
  });

  test('delegates password sign-in and preserves password whitespace', () async {
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        expect(request.url.path, '/auth/v1/token');
        expect(request.url.queryParameters['grant_type'], 'password');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['email'], 'person@example.com');
        expect(body['password'], ' password with spaces ');
        return http.Response(
          '{"msg":"Invalid login credentials","code":"invalid_credentials"}',
          400,
          headers: {'content-type': 'application/json'},
        );
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    await expectLater(
      auth.signIn(' person@example.com ', ' password with spaces '),
      throwsA(isA<AuthException>()),
    );
  });

  test('does not disclose account state in password sign-in errors', () async {
    for (final providerError in [
      {'status': 400, 'code': 'invalid_credentials', 'msg': 'Unknown user'},
      {'status': 403, 'code': 'email_not_confirmed', 'msg': 'Email unconfirmed'},
    ]) {
      final provider = SupabaseClient(
        'https://identity.example',
        'public-key',
        httpClient: MockClient((_) async => http.Response(
          jsonEncode(providerError), providerError['status'] as int,
          headers: {'content-type': 'application/json'},
        )),
      );
      addTearDown(provider.dispose);
      await expectLater(
        IdentityAuth(supabase: provider).signIn('person@example.com', 'example'),
        throwsA(isA<AuthException>().having((error) => error.message, 'message',
          'Unable to sign in. Check your credentials and email verification.')),
      );
    }
  });

  test('password sign-in does not report a transport or parse failure as bad credentials', () async {
    for (final simulate in <Future<http.Response> Function()>[
      () async => throw http.ClientException('synthetic connection failure'),
      () async => http.Response('not a provider JSON response', 503),
      () async => http.Response('not a provider JSON response', 400),
    ]) {
      final provider = SupabaseClient(
        'https://identity.example',
        'public-key',
        httpClient: MockClient((request) async {
          expect(request.url.path, '/auth/v1/token');
          return simulate();
        }),
      );
      addTearDown(provider.dispose);
      await expectLater(
        IdentityAuth(supabase: provider).signIn('person@example.com', 'fixture-only'),
        throwsA(isA<AuthException>()
          .having((error) => error.statusCode, 'status', '503')
          .having((error) => error.message, 'message',
            'Sign-in is temporarily unavailable. Try again later.')),
      );
    }
  });

  test('password sign-in preserves rate-limit feedback', () async {
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((_) async => http.Response(
        '{"code":"over_request_rate_limit","message":"synthetic limit"}',
        429, headers: {'content-type': 'application/json'},
      )),
    );
    addTearDown(provider.dispose);
    await expectLater(
      IdentityAuth(supabase: provider).signIn('person@example.com', 'fixture-only'),
      throwsA(isA<AuthException>()
        .having((error) => error.statusCode, 'status', '429')
        .having((error) => error.message, 'message',
          'Too many sign-in attempts. Try again later.')),
    );
  });

  test('verifies a phone change through the signed-in Supabase client', () async {
    const user = {
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aud': 'authenticated', 'created_at': '2026-01-01T00:00:00Z',
      'app_metadata': <String, dynamic>{},
    };
    const initial = 'e652e70c-d543-4222-a4fd-c68869ed6150';
    final calls = <String>[];
    var verificationRequests = 0;

    Map<String, dynamic> sessionData(String id, {bool confirmed = false}) {
      final claims = base64Url.encode(utf8.encode(jsonEncode({
        'session_id': id,
        'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
      }))).replaceAll('=', '');
      return {
        'access_token': 'e30.$claims.fixture',
        'token_type': 'bearer', 'refresh_token': 'test-refresh-token',
        'user': confirmed ? {
          ...user, 'phone': '15551234567',
          'phone_confirmed_at': '2026-01-01T00:00:00Z',
        } : user,
      };
    }

    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((request) async {
        calls.add(request.url.path);
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['phone'], '+15551234567');
        Object response = user;
        if (request.url.path == '/auth/v1/user') {
          expect(request.method, 'PUT');
        } else {
          expect(request.url.path, '/auth/v1/verify');
          expect(body['type'], 'phone_change');
          expect(body['token'], '012345');
          response = ++verificationRequests == 1 ? {'message': 'Additional code required'} : sessionData(initial, confirmed: true);
        }
        return http.Response(
          jsonEncode(response),
          200, headers: {'content-type': 'application/json'},
        );
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    await expectLater(auth.requestPhoneVerification('5551234567'), throwsArgumentError);
    await expectLater(auth.requestPhoneVerification('+15551234567'), throwsStateError);
    expect(calls, isEmpty);

    Future<void> useSession(String id) async {
      await provider.auth.recoverSession(jsonEncode(sessionData(id)));
    }

    await useSession(initial);
    final confirm = await auth.requestPhoneVerification(' +15551234567 ');
    expect(() => confirm('not a code'), throwsArgumentError);
    await useSession('6c511ff5-8c23-4fcc-94a2-0c8f4dc649f0');
    expect(() => confirm('012345'), throwsStateError);
    expect(calls, ['/auth/v1/user']);

    await useSession(initial);
    final pending = await confirm(' 012345 ');
    expect(pending.session, isNull);
    final result = await confirm('012345');
    expect(result.session?.user.id, user['id']);
    expect(result.user?.phone, '15551234567');
    expect(() => confirm('012345'), throwsStateError);
    expect(calls, ['/auth/v1/user', '/auth/v1/verify', '/auth/v1/verify']);
  });

  test('routes phone signup and sign-in to the provider', () async {
    const phone = '+15551234567';
    const password = ' password remains exact ';
    final routes = <String>[];
    final provider = SupabaseClient(
      'https://identity.example', 'public-key',
      httpClient: MockClient((request) async {
        final path = request.url.path;
        routes.add(path);
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['phone'], phone);
        switch (path) {
          case '/auth/v1/signup':
            expect(body['channel'], 'sms');
            expect(body['password'], password);
            break;
          case '/auth/v1/token':
            expect(body['password'], password);
            break;
          case '/auth/v1/otp':
            expect(body['create_user'], false);
            expect(body['channel'], 'sms');
            break;
          case '/auth/v1/verify':
            expect(body['type'], 'sms');
            expect(body['token'], '012345');
            break;
          default:
            fail('Unexpected request: $path');
        }
        return http.Response('{"msg":"fixture denial"}', 400,
          headers: {'content-type': 'application/json'});
      }),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    for (final operation in <Future<dynamic> Function()>[
      () => auth.signUpWithPhone(' $phone ', password),
      () => auth.signInWithPhone(phone, password),
      () => auth.requestSmsSignIn(phone),
      () => auth.verifySmsCode(phone, ' 012345 '),
    ]) {
      await expectLater(operation(), throwsA(isA<AuthException>()));
    }
    expect(routes, ['/auth/v1/signup', '/auth/v1/token', '/auth/v1/otp', '/auth/v1/verify']);
  });

  test('requires a current recovery event before changing a password', () async {
    final provider = SupabaseClient(
      'https://identity.example',
      'public-key',
      httpClient: MockClient((_) async => throw StateError('Unexpected request')),
    );
    addTearDown(provider.dispose);
    final auth = IdentityAuth(supabase: provider);
    await expectLater(
      auth.completeRecovery(
        const AuthState(AuthChangeEvent.passwordRecovery, null),
        'new-long-password',
        'new-long-password',
      ),
      throwsStateError,
    );
  });
}
