import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

class _PolicyApi extends IdentityApi {
  _PolicyApi(super.client, this.document);

  final Map<String, dynamic> document;
  final requests = <(String, String, Object?)>[];
  Completer<void>? recordBarrier;

  @override
  Future<Map<String, dynamic>> request(String method, String path, [Object? body]) async {
    requests.add((method, path, body));
    if (method == 'GET') return {'documents': [document]};
    await recordBarrier?.future;
    return {...document, 'recorded_at': '2026-12-05T12:00:00Z'};
  }
}

// Widget tests own the session synchronously. Provider lifecycle and network
// timers are intentionally not run inside Flutter's fake frame clock.
class _FixtureAuth implements GoTrueClient {
  @override
  Session? currentSession;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FixtureClient implements SupabaseClient {
  @override
  final _FixtureAuth auth = _FixtureAuth();

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Session _session(_FixtureClient provider, String sessionId) {
  final payload = base64Url.encode(utf8.encode(jsonEncode({
    'session_id': sessionId,
    'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
  }))).replaceAll('=', '');
  final session = Session.fromJson({
    'access_token': 'e30.$payload.fixture',
    'token_type': 'bearer',
    'refresh_token': 'fixture-only',
    'user': {
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aud': 'authenticated',
      'created_at': '2026-12-05T12:00:00Z',
      'app_metadata': <String, dynamic>{},
    },
  })!;
  provider.auth.currentSession = session;
  return session;
}

void main() {
  testWidgets('policy review is hidden by default and explicitly records verified text', (tester) async {
    final provider = _FixtureClient();
    final session = _session(provider, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const content = 'Synthetic policy. <b>Displayed literally</b>';
    final bytes = Uint8List.fromList(utf8.encode(content));
    final digest = sha256.convert(bytes).toString();
    final api = _PolicyApi(provider, {
      'kind': 'terms', 'version': 'v2', 'document_sha256': digest, 'recorded_at': null,
    });
    var match = false;
    Widget view({bool enabled = false}) => MaterialApp(home: Scaffold(body: IdentityPolicyReview(
      enabled: enabled, api: api, expectedSession: session, kind: IdentityPolicyKind.terms,
      loadDocument: (_, _) async => match ? bytes : Uint8List.fromList(utf8.encode('Unmatched text')),
    )));
    await tester.pumpWidget(view());
    expect(find.text('Review current terms'), findsNothing);
    expect(api.requests, isEmpty);
    await tester.pumpWidget(view(enabled: true));
    await tester.tap(find.text('Review current terms'));
    await tester.pumpAndSettle();
    expect(find.text('The current document could not be verified.'), findsOneWidget);
    expect(find.text('Accept terms'), findsNothing);
    match = true;
    await tester.tap(find.text('Review current terms'));
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((widget) => widget is SelectableText && widget.data == content), findsOneWidget);
    expect(api.requests.map((call) => call.$1), ['GET', 'GET']);
    await tester.tap(find.text('Close review'));
    await tester.pumpAndSettle();
    expect(api.requests.map((call) => call.$1), ['GET', 'GET']);
    await tester.tap(find.text('Review current terms'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Accept terms'));
    await tester.pumpAndSettle();
    expect(find.text('Terms accepted for this version.'), findsOneWidget);
    expect(find.text('Accept terms'), findsNothing);
    expect(api.requests.last.$3, {
      'kind': 'terms', 'version': 'v2', 'document_sha256': digest, 'action': 'accept_terms',
    });
  });

  testWidgets('separate privacy action discards an earlier session result', (tester) async {
    final provider = _FixtureClient();
    final previous = _session(provider, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    final bytes = Uint8List.fromList(utf8.encode('Synthetic notice.'));
    final digest = sha256.convert(bytes).toString();
    final api = _PolicyApi(provider, {
      'kind': 'privacy_notice', 'version': 'v2', 'document_sha256': digest, 'recorded_at': null,
    })..recordBarrier = Completer<void>();
    Widget view(Session session) => MaterialApp(home: Scaffold(body: IdentityPolicyReview(
      enabled: true, api: api, expectedSession: session, kind: IdentityPolicyKind.privacyNotice,
      loadDocument: (_, _) async => bytes,
    )));
    await tester.pumpWidget(view(previous));
    await tester.tap(find.text('Review current privacy notice'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Acknowledge privacy notice'));
    await tester.pump();
    expect(api.requests.last.$3, {
      'kind': 'privacy_notice', 'version': 'v2', 'document_sha256': digest,
      'action': 'acknowledge_privacy_notice',
    });
    final next = _session(provider, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    await tester.pumpWidget(view(next));
    api.recordBarrier!.complete();
    await tester.pumpAndSettle();
    expect(find.text('Privacy notice acknowledged for this version.'), findsNothing);
    expect(find.text('Acknowledge privacy notice'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
