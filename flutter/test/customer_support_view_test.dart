import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/customer_support_view.dart';
import 'package:trillionai_identity/support_view_payload.dart';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

void main() {
  test('only exact support fields are accepted', () {
    final now = DateTime.utc(2026, 12, 5, 12);
    final value = {'grant_id': id, 'expires_at': '2026-12-05T12:10:00Z'};
    expect(supportGrant(value, now)?.id, id);
    expect(supportGrant({...value, 'access_token': 'synthetic'}, now), isNull);
    expect(supportGrant(value, now.add(const Duration(minutes: 10))), isNull);
    expect(
      supportAuthenticatorStatus({
        'email_verified': true,
        'authenticator_configured': false,
      }),
      isFalse,
    );
    expect(
      supportAuthenticatorStatus({
        'email_verified': true,
        'authenticator_configured': false,
        'email': 'private@example.test',
      }),
      isNull,
    );
  });

  testWidgets('customer must grant consent and may revoke the reference', (
    tester,
  ) async {
    var granted = 0;
    var revoked = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: CustomerSupportConsent(
            open: () async {
              granted++;
              return {
                'grant_id': id,
                'expires_at':
                    DateTime.now()
                        .toUtc()
                        .add(const Duration(minutes: 5))
                        .toIso8601String(),
              };
            },
            revoke: () async {
              revoked++;
            },
          ),
        ),
      ),
    );
    final allow = find.widgetWithText(
      OutlinedButton,
      'Allow read-only support',
    );
    expect(tester.widget<OutlinedButton>(allow).onPressed, isNull);
    await tester.tap(find.byType(CheckboxListTile));
    await tester.pump();
    await tester.tap(allow);
    await tester.pump();
    expect(granted, 1);
    expect(find.text(id), findsOneWidget);
    await tester.tap(find.text('Revoke read-only support'));
    await tester.pump();
    expect(revoked, 1);
    expect(find.text(id), findsNothing);
  });

  testWidgets('owner clear drops a delayed response', (tester) async {
    final pending = Completer<Map<String, dynamic>>();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: OwnerSupportView(load: (_) => pending.future)),
      ),
    );
    await tester.enterText(find.byType(TextField), id);
    await tester.tap(find.text('Check read-only support view'));
    await tester.pump();
    await tester.tap(find.text('Clear support result'));
    pending.complete({
      'email_verified': true,
      'authenticator_configured': false,
    });
    await tester.pump();
    expect(find.text('Email verified'), findsNothing);
    expect(find.text(id), findsNothing);
  });
}
