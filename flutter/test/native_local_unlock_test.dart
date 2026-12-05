import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

const _account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const _otherAccount = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const _firstSession = 'aaaaaaaa-cccc-4aaa-8aaa-aaaaaaaaaaaa';
const _secondSession = 'bbbbbbbb-cccc-4bbb-8bbb-bbbbbbbbbbbb';
const _secretView = 'Private account view';
const _unlock = 'Unlock with biometrics';

// The mounted tests own a synchronous provider-event seam, so no real-time
// SDK transport or timers run inside Flutter's fake frame clock.
class _FixtureAuth implements GoTrueClient {
  final changes = StreamController<AuthState>.broadcast(sync: true);

  @override
  Session? currentSession;

  @override
  Stream<AuthState> get onAuthStateChange => changes.stream;

  void use(Session session) {
    currentSession = session;
    changes.add(AuthState(AuthChangeEvent.signedIn, session));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FixtureClient implements SupabaseClient {
  @override
  final _FixtureAuth auth = _FixtureAuth();

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Session _session(String user, String id, {bool anonymous = false}) {
  final claims = base64Url.encode(utf8.encode(jsonEncode({
    'session_id': id,
    'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
  }))).replaceAll('=', '');
  return Session.fromJson({
    'access_token': 'e30.$claims.fixture',
    'token_type': 'bearer',
    'user': {
      'id': user, 'aud': 'authenticated', 'created_at': '2026-01-01T00:00:00Z',
      'is_anonymous': anonymous,
    },
  })!;
}

Future<void> _show(
  WidgetTester tester, SupabaseClient client, Future<bool> Function() prompt,
  {VoidCallback? signOut}
) => tester.pumpWidget(MaterialApp(home: Scaffold(body: IdentityNativeLocalUnlock(
  supabase: client, requestBiometric: prompt, onSignOut: signOut,
  child: const Text(_secretView),
))));

void _lifecycle(WidgetTester tester, AppLifecycleState state) =>
    tester.binding.handleAppLifecycleStateChanged(state);

void main() {
  testWidgets('biometric approval reveals only the same foreground session', (tester) async {
    _lifecycle(tester, AppLifecycleState.resumed);
    final client = _FixtureClient();
    addTearDown(client.auth.changes.close);
    client.auth.use(_session(_account, _firstSession));
    var result = Completer<bool>();
    var prompts = 0;
    final Future<bool> Function() prompt = () {
      prompts++;
      return result.future;
    };
    await _show(tester, client, prompt);
    expect(find.text(_secretView), findsNothing);
    await tester.tap(find.text(_unlock));
    await tester.tap(find.text(_unlock)); // Same frame: no second OS prompt.
    await tester.pump();
    expect(prompts, 1);
    _lifecycle(tester, AppLifecycleState.inactive);
    await tester.pump();
    expect(find.text(_secretView), findsNothing);
    _lifecycle(tester, AppLifecycleState.resumed);
    result.complete(true);
    await tester.pumpAndSettle();
    expect(find.text(_secretView), findsOneWidget);
    _lifecycle(tester, AppLifecycleState.inactive);
    await tester.pump();
    expect(find.text(_secretView), findsNothing);
    _lifecycle(tester, AppLifecycleState.resumed);
    await tester.pump();
    expect(find.text(_secretView), findsNothing);
    result = Completer<bool>();
    await tester.tap(find.text(_unlock));
    await tester.pump();
    _lifecycle(tester, AppLifecycleState.hidden);
    _lifecycle(tester, AppLifecycleState.paused);
    _lifecycle(tester, AppLifecycleState.resumed);
    result.complete(true);
    await tester.pumpAndSettle();
    expect(find.text(_secretView), findsNothing);
    expect(find.text(_unlock), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  }, timeout: const Timeout(Duration(seconds: 45)));

  testWidgets('sign-out intent and replacement sessions reject late approval', (tester) async {
    _lifecycle(tester, AppLifecycleState.resumed);
    final client = _FixtureClient();
    addTearDown(client.auth.changes.close);
    client.auth.use(_session(_account, _firstSession));
    var calls = 0;
    var result = Completer<bool>();
    final Future<bool> Function() prompt = () => result.future;
    await _show(tester, client, prompt, signOut: () { calls++; });
    await tester.tap(find.text(_unlock));
    await tester.pump();
    await tester.tap(find.text('Sign out'));
    result.complete(true);
    await tester.pumpAndSettle();
    expect(calls, 1);
    expect(find.text(_secretView), findsNothing);
    result = Completer<bool>();
    await tester.tap(find.text(_unlock));
    await tester.pump();
    client.auth.use(_session(_otherAccount, _secondSession));
    result.complete(true);
    await tester.pumpAndSettle();
    expect(find.text(_secretView), findsNothing);
    expect(find.text(_unlock), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  }, timeout: const Timeout(Duration(seconds: 45)));

  testWidgets('unavailable biometrics or an anonymous session never reveal content', (tester) async {
    _lifecycle(tester, AppLifecycleState.resumed);
    final client = _FixtureClient();
    addTearDown(client.auth.changes.close);
    client.auth.use(_session(_account, _firstSession));
    final Future<bool> Function() prompt = () async {
      throw StateError('private platform details');
    };
    await _show(tester, client, prompt);
    await tester.tap(find.text(_unlock));
    await tester.pumpAndSettle();
    expect(find.text('Could not unlock this screen. Try again.'), findsOneWidget);
    expect(find.textContaining('private platform details'), findsNothing);
    expect(find.text(_secretView), findsNothing);
    client.auth.use(_session(_otherAccount, _secondSession, anonymous: true));
    await tester.pumpAndSettle();
    expect(find.text(_unlock), findsNothing);
    expect(find.text(_secretView), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  }, timeout: const Timeout(Duration(seconds: 45)));
}
