import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/account_first_steps.dart';

void main() {
  testWidgets('first steps require both a checked customer and confirmed email',
      (tester) async {
    const confirmed = '2026-12-04T12:00:00Z';
    Future<void> show(String? role, String? time) => tester.pumpWidget(
      MaterialApp(home: Scaffold(body: AccountFirstSteps(
        verifiedRole: role,
        emailConfirmedAt: time,
      ))),
    );

    for (final state in [
      (null, confirmed),
      ('owner', confirmed),
      ('admin', confirmed),
      ('customer', null),
      ('customer', 'invalid-date'),
    ]) {
      await show(state.$1, state.$2);
      expect(find.text('Getting started'), findsNothing);
    }

    await show('customer', confirmed);
    expect(find.text('Getting started'), findsOneWidget);
    expect(find.text('Protect your account'), findsNothing);
    await tester.tap(find.text('Getting started'));
    await tester.pumpAndSettle();
    expect(find.text('Protect your account'), findsOneWidget);
    expect(find.text('Review signed-in devices'), findsOneWidget);

    await show(null, confirmed);
    expect(find.text('Getting started'), findsNothing);
    expect(find.text('Protect your account'), findsNothing);
  });
}
