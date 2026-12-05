import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/invitation_receipt.dart';
import 'package:trillionai_identity/organisation_invitations.dart';

void main() {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  final code = List.filled(43, 'A').join();
  const expiry = '2026-12-15T00:00:00.000Z';
  final valid = <String, dynamic>{'id': id, 'token': code, 'expiresAt': expiry};

  test('only the existing typed receipts can represent success', () {
    expect(issuedInvitation(valid)?.token, code);
    expect(issuedInvitation({...valid, 'id': 'unknown'}), isNull);
    expect(issuedInvitation({...valid, 'token': 'short'}), isNull);
    expect(issuedInvitation({...valid, 'expiresAt': '2026-12-15'}), isNull);
    expect(issuedInvitation({}), isNull);
    expect(acceptedInvitation({'organisation_id': id}), isTrue);
    expect(acceptedInvitation({'organisation_id': 'unknown'}), isFalse);
    expect(acceptedInvitation({}), isFalse);
  });

  testWidgets('empty successes and a late response never expose a code', (
    tester,
  ) async {
    var requests = 0;
    var session = 'first';
    Map<String, dynamic> response = {};
    Completer<Map<String, dynamic>>? held;
    Widget view() {
      final captured = session;
      return MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: OrganisationInvitations(
              key: ValueKey(captured),
              isCurrentSession: () => captured == session,
              request: (method, path, body) async {
                requests++;
                final pending = held;
                return pending == null ? response : await pending.future;
              },
            ),
          ),
        ),
      );
    }

    Future<void> tap(String text) async {
      final control = find.widgetWithText(FilledButton, text);
      await tester.ensureVisible(control);
      await tester.tap(control);
      await tester.pump();
    }

    await tester.pumpWidget(view());
    await tap('Create invitation');
    expect(find.textContaining('creation status is unknown'), findsOneWidget);
    expect(find.byType(SelectableText), findsNothing);

    await tap('Accept invitation');
    expect(find.textContaining('acceptance status is unknown'), findsOneWidget);

    response = {'organisation_id': id};
    await tap('Accept invitation');
    expect(find.text('Invitation accepted.'), findsOneWidget);

    final pending = Completer<Map<String, dynamic>>();
    held = pending;
    await tap('Create invitation');
    session = 'replacement';
    await tester.pumpWidget(view());
    pending.complete(valid);
    await tester.pump();
    expect(find.byType(SelectableText), findsNothing);
    expect(
      find.text(
        'Share the invitation code privately with the intended recipient.',
      ),
      findsNothing,
    );
    expect(requests, 4);
  });
}
