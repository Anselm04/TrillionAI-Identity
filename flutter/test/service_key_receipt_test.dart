import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/service_credentials.dart';
import 'package:trillionai_identity/service_key_receipt.dart';

void main() {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  final key = 'tai_sk_${List.filled(64, 'a').join()}';
  final valid = <String, dynamic>{
    'id': id,
    'name': 'Synthetic key',
    'secret': key,
    'scopes': ['identity:service:read'],
    'expires_at': '2026-12-15T00:00:00.000Z',
    'one_time_display': true,
  };

  test('requires a complete matching one-time receipt', () {
    expect(parseOneTimeServiceKey(valid, 'Synthetic key') == key, isTrue);
    expect(parseOneTimeServiceKey(valid, 'Different label'), isNull);
    expect(
      parseOneTimeServiceKey({
        ...valid,
        'one_time_display': false,
      }, 'Synthetic key'),
      isNull,
    );
    expect(
      parseOneTimeServiceKey({...valid, 'scopes': []}, 'Synthetic key'),
      isNull,
    );
    expect(
      parseOneTimeServiceKey({...valid, 'secret': 'unknown'}, 'Synthetic key'),
      isNull,
    );
  });

  testWidgets('clears the previous key and ignores a late receipt', (
    tester,
  ) async {
    var session = 'first';
    var posts = 0;
    Map<String, dynamic> reply = valid;
    Completer<Map<String, dynamic>>? hold;
    Widget view() {
      final captured = session;
      return MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: ServiceCredentials(
              key: ValueKey(captured),
              isCurrentSession: () => captured == session,
              organisationId: id,
              clientId: id,
              request: (method, path, body) async {
                expect(method, 'GET');
                return {
                  'credentials': <Map<String, dynamic>>[],
                  'next_cursor': null,
                };
              },
              requestMutation: (method, path, status, body) async {
                expect(method, 'POST');
                expect(status, 201);
                posts++;
                final pending = hold;
                return pending == null ? reply : await pending.future;
              },
            ),
          ),
        ),
      );
    }

    Future<void> issue() async {
      await tester.enterText(find.byType(TextField), 'Synthetic key');
      final button = find.widgetWithText(FilledButton, 'Generate credential');
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pump();
    }

    await tester.pumpWidget(view());
    await issue();
    expect(find.byType(SelectableText), findsOneWidget);
    reply = {'secret': 'not-a-key'};
    await issue();
    expect(find.byType(SelectableText), findsNothing);
    expect(
      find.textContaining('Credential creation status is unknown'),
      findsOneWidget,
    );
    final pending = Completer<Map<String, dynamic>>();
    hold = pending;
    await issue();
    session = 'replacement';
    await tester.pumpWidget(view());
    pending.complete(valid);
    await tester.pump();
    expect(find.byType(SelectableText), findsNothing);
    expect(posts, 3);
  });
}
