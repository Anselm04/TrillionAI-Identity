import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/connected_accounts.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

void main() {
  test('reads only the captured account and projects fixed provider categories', () async {
    const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const foreign = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const user = {
      'id': uid,
      'aud': 'authenticated',
      'created_at': '2026-01-01T00:00:00Z',
      'app_metadata': {'providers': ['facebook']},
    };
    Map<String, dynamic> linked(String provider, [String owner = uid]) => {
      'id': 'private-id', 'provider': provider, 'user_id': owner,
      'identity_data': {'email': 'private@example.invalid'},
    };
    final claims = base64Url.encode(utf8.encode(jsonEncode({
      'session_id': 'e652e70c-d543-4222-a4fd-c68869ed6150',
      'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
    }))).replaceAll('=', '');
    final token = 'e30.$claims.fixture';
    dynamic identities = [linked('apple'), linked('google'), linked('apple'), linked('private-provider')];
    var responseOwner = uid;
    var calls = 0;
    final provider = SupabaseClient('https://identity.example', 'public-key',
      authOptions: const AuthClientOptions(authFlowType: AuthFlowType.implicit),
      httpClient: MockClient((request) async {
        calls++;
        expect(request.method, 'GET');
        expect(request.url.path, '/auth/v1/user');
        expect(request.headers['authorization'], 'Bearer $token');
        return http.Response(jsonEncode({
          ...user, 'id': responseOwner, if (identities != null) 'identities': identities,
        }), 200, headers: {'content-type': 'application/json'});
      }),
    );
    addTearDown(provider.dispose);
    final identity = IdentityAuth(supabase: provider);
    await expectLater(identity.listConnectedAccounts(), throwsStateError);
    expect(calls, 0);
    await provider.auth.recoverSession(jsonEncode({
      'access_token': token, 'token_type': 'bearer',
      'refresh_token': 'test-refresh-token', 'user': user,
    }));
    expect(await identity.listConnectedAccounts(expectedSession: provider.auth.currentSession),
      [ConnectedAccountProvider.google, ConnectedAccountProvider.apple, ConnectedAccountProvider.other]);
    identities = [];
    expect(await identity.listConnectedAccounts(), isEmpty);
    identities = null;
    await expectLater(identity.listConnectedAccounts(), throwsStateError);
    identities = [linked('google', foreign)];
    await expectLater(identity.listConnectedAccounts(), throwsStateError);
    identities = [];
    responseOwner = foreign;
    await expectLater(identity.listConnectedAccounts(), throwsStateError);
    expect(calls, 5);
  });

  testWidgets('stalled read is unavailable and late labels never reappear', (tester) async {
    final pending = Completer<List<ConnectedAccountProvider>>();
    var reads = 0;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ConnectedAccounts(
      load: () async {
        reads++;
        if (reads == 1) return pending.future;
        return [ConnectedAccountProvider.email];
      },
    ))));
    expect(find.text('Checking connected accounts.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 8));
    await tester.pump();
    expect(find.text('Connected account information is unavailable.'), findsOneWidget);
    expect(reads, 1);
    pending.complete([ConnectedAccountProvider.apple]);
    await tester.pump();
    expect(find.text('Apple'), findsNothing);
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(reads, 2);
    expect(find.text('Email'), findsOneWidget);
  });

  testWidgets('renders only fixed labels and clears them before retry', (tester) async {
    var unavailable = false;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ConnectedAccounts(
      load: () async {
        if (unavailable) throw StateError('private provider detail');
        return [ConnectedAccountProvider.apple, ConnectedAccountProvider.other];
      },
    ))));
    await tester.pumpAndSettle();
    expect(find.text('Apple'), findsOneWidget);
    expect(find.text('Other provider'), findsOneWidget);
    unavailable = true;
    await tester.tap(find.text('Refresh connected accounts'));
    await tester.pumpAndSettle();
    expect(find.text('Apple'), findsNothing);
    expect(find.text('private provider detail'), findsNothing);
    expect(find.text('Connected account information is unavailable.'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);
  });
}
