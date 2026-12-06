import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/password_grant_http_client.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

const provider = 'https://auth.example.invalid/gateway';
final grant = Uri.parse('$provider/auth/v1/token?grant_type=password');

class FixtureClient extends http.BaseClient {
  FixtureClient(this.reply);
  final Future<http.StreamedResponse> Function(http.BaseRequest) reply;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      reply(request);
}

class FixturePkceStore extends GotrueAsyncStorage {
  final Map<String, String> values = {};

  @override
  Future<String?> getItem({required String key}) async => values[key];

  @override
  Future<void> setItem({required String key, required String value}) async {
    values[key] = value;
  }

  @override
  Future<void> removeItem({required String key}) async {
    values.remove(key);
  }
}

void main() {
  test(
    'real SDK gets an unavailable result, no retry or session, when the grant body stalls',
    () async {
      var calls = 0;
      final aborted = Completer<void>();
      final client = PasswordGrantHttpClient(
        provider,
        FixtureClient((request) async {
          calls++;
          expect(request.url, grant);
          expect(request.followRedirects, isFalse);
          final abortable = request as http.AbortableRequest;
          final body = StreamController<List<int>>();
          unawaited(
            abortable.abortTrigger!.then((_) {
              aborted.complete();
              unawaited(body.close());
            }),
          );
          return http.StreamedResponse(body.stream, 200);
        }),
        deadline: const Duration(milliseconds: 100),
      );
      final providerClient = SupabaseClient(
        provider,
        'fixture-public-key',
        httpClient: client,
        authOptions: const AuthClientOptions(autoRefreshToken: false),
      );
      addTearDown(() async {
        await providerClient.dispose();
        client.close();
      });
      final identity = IdentityAuth(supabase: providerClient);
      await expectLater(
        identity.signIn('synthetic@example.invalid', 'fixture-only-password'),
        throwsA(
          isA<AuthException>()
              .having((e) => e.statusCode, 'statusCode', '503')
              .having(
                (e) => e.message,
                'message',
                'Sign-in is temporarily unavailable. Try again later.',
              ),
        ),
      );
      await aborted.future.timeout(const Duration(seconds: 2));
      expect(calls, 1);
      expect(providerClient.auth.currentSession, isNull);
    },
  );

  for (final action in ['recover', 'resend']) {
    test(
      'actual SDK $action body stall aborts exactly one mail request',
      () async {
        final called = <String>[];
        final aborted = Completer<void>();
        final client = PasswordGrantHttpClient(
          provider,
          FixtureClient((request) async {
            called.add(request.url.path);
            expect(request.followRedirects, isFalse);
            final body = StreamController<List<int>>();
            final requestAbort =
                (request as http.AbortableRequest).abortTrigger!;
            unawaited(
              requestAbort.then((_) {
                aborted.complete();
                unawaited(body.close());
              }),
            );
            return http.StreamedResponse(body.stream, 200);
          }),
          recoveryMailDeadline: const Duration(milliseconds: 80),
        );
        final providerClient = SupabaseClient(
          provider,
          'fixture-public-key',
          httpClient: client,
          authOptions: AuthClientOptions(
            authFlowType: AuthFlowType.pkce,
            autoRefreshToken: false,
            pkceAsyncStorage: FixturePkceStore(),
          ),
        );
        addTearDown(() async {
          await providerClient.dispose();
          client.close();
        });
        final identity = IdentityAuth(
          supabase: providerClient,
          verificationUrl: 'https://app.example.invalid/verified',
          recoveryUrl: 'https://app.example.invalid/reset',
        );
        final outcome =
            action == 'recover'
                ? identity.requestRecovery('synthetic@example.invalid')
                : identity.resendVerification('synthetic@example.invalid');
        await expectLater(
          outcome,
          throwsA(
            isA<AuthRetryableFetchException>().having(
              (error) => error.message,
              'message',
              contains('Provider email delivery could not be confirmed.'),
            ),
          ),
        );
        await aborted.future.timeout(const Duration(seconds: 2));
        expect(called, ['/gateway/auth/v1/$action']);
        expect(providerClient.auth.currentSession, isNull);
      },
    );
  }

  test(
    'other provider traffic retains its request and cancellation object',
    () async {
      http.BaseRequest? seen;
      final client = PasswordGrantHttpClient(
        provider,
        FixtureClient((request) async {
          seen = request;
          return http.StreamedResponse(Stream.value([]), 200);
        }),
      );
      addTearDown(client.close);
      final requests = [
        http.Request('GET', grant),
        http.Request(
          'POST',
          Uri.parse('$provider/auth/v1/token?grant_type=refresh_token'),
        ),
        http.Request('POST', Uri.parse('$provider/auth/v1/otp')),
        http.Request('GET', Uri.parse('$provider/auth/v1/recover')),
        http.Request(
          'POST',
          Uri.parse('https://other.example.invalid/gateway/auth/v1/resend'),
        ),

        http.Request(
          'POST',
          Uri.parse(
            'https://other.example.invalid/gateway/auth/v1/token?grant_type=password',
          ),
        ),
      ];
      for (final request in requests) {
        final result = await client.send(request);
        expect(seen, same(request));
        await result.stream.drain<void>();
      }
    },
  );

  test(
    'password POST keeps its body, headers and existing cancellation',
    () async {
      final externalAbort = Completer<void>();
      final observed = Completer<void>();
      final client = PasswordGrantHttpClient(
        provider,
        FixtureClient((request) async {
          final abortable = request as http.AbortableRequest;
          expect(abortable.body, '{"fixture":true}');
          expect(abortable.headers['content-type'], 'application/json');
          expect(abortable.followRedirects, isFalse);
          externalAbort.complete();
          await abortable.abortTrigger!.timeout(const Duration(seconds: 2));
          observed.complete();
          throw http.ClientException('fixture caller aborted');
        }),
      );
      addTearDown(client.close);
      final request =
          http.AbortableRequest(
              'POST',
              grant,
              abortTrigger: externalAbort.future,
            )
            ..headers['content-type'] = 'application/json'
            ..body = '{"fixture":true}';
      await expectLater(
        client.send(request),
        throwsA(isA<http.ClientException>()),
      );
      await observed.future.timeout(const Duration(seconds: 2));
    },
  );
}
