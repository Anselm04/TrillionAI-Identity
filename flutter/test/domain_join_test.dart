import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/domain_join.dart';
import 'package:trillionai_identity/identity_api.dart';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const row = {
  'request_id': id,
  'email': 'pending@example.test',
  'requested_at': '2026-12-05T08:30:00+00:00',
};

void main() {
  test('review query has an exact organisation and bounded cursor', () {
    expect(
      domainJoinReviewPath(id, id),
      '/v1/organisations/$id/domain-join-requests?limit=20&after=$id',
    );
    expect(
      () => domainJoinReviewPath('../second', null),
      throwsFormatException,
    );
  });

  testWidgets('intake displays only the neutral receipt', (tester) async {
    final result = Completer<Map<String, dynamic>>();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: DomainJoinIntake(submit: () => result.future)),
      ),
    );
    await tester.tap(find.text('Request organisation review'));
    await tester.pump();
    result.complete({
      'message': 'If eligible, your request will be available for review.',
    });
    await tester.pump();
    expect(
      find.text('If eligible, your request will be available for review.'),
      findsOneWidget,
    );
    expect(find.textContaining('pending@example.test'), findsNothing);
  });

  testWidgets('discard late review contact after replacing the team', (
    tester,
  ) async {
    var result = Completer<Map<String, dynamic>>();
    Future<void> mount(String scope) => tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: DomainJoinReview(
            key: ValueKey(scope),
            load: (_) => result.future,
          ),
        ),
      ),
    );
    await mount('first');
    await tester.tap(find.text('Load domain join requests'));
    await tester.pump();
    final old = result;
    result = Completer<Map<String, dynamic>>();
    await mount('second');
    old.complete({
      'requests': [row],
      'next': null,
    });
    await tester.pump();
    expect(find.textContaining('pending@example.test'), findsNothing);

    await tester.tap(find.text('Load domain join requests'));
    await tester.pump();
    result.complete({
      'requests': [row],
      'next': null,
    });
    await tester.pump();
    expect(find.textContaining('pending@example.test'), findsOneWidget);
    await tester.tap(find.text('Clear domain join requests'));
    await tester.pump();
    expect(find.textContaining('pending@example.test'), findsNothing);
  });

  testWidgets(
    'MFA requirement stays neutral and does not show server details',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: DomainJoinReview(
              load:
                  (_) async =>
                      throw IdentityRequestException(401, 'private reason', {}),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Load domain join requests'));
      await tester.pump();
      expect(
        find.text('Verify your authenticator again before reviewing requests.'),
        findsOneWidget,
      );
      expect(find.textContaining('private reason'), findsNothing);
    },
  );
}
