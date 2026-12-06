import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/recorded_password_sign_ins.dart';
import 'package:trillionai_identity/identity_operation_status.dart';

void main() {
  testWidgets('recorded date view refreshes and drops data after a session switch',
      (tester) async {
    var request = Completer<Map<String, dynamic>>();
    const button = 'View recorded sign-ins';
    const empty = 'No sign-ins were recorded from this source in the last 30 days.';
    Map<String, dynamic> reply(List<Map<String, String>> entries) =>
        {'source': 'identity_api_password', 'days': 30, 'entries': entries};
    Future<void> show(String id) => tester.pumpWidget(MaterialApp(
      home: Scaffold(body: RecordedPasswordSignIns(
        key: ValueKey(id),
        load: () => request.future,
      )),
    ));

    await show('initial');
    final status = find.byType(IdentityOperationStatus);
    final initialStatus = tester.element(status);
    expect(tester.widget<IdentityOperationStatus>(status).message, isEmpty);
    expect(find.text(empty), findsNothing);
    await tester.tap(find.text(button));
    await tester.pump();
    expect(find.text('Loading recorded sign-ins.'), findsOneWidget);
    request.complete(reply([]));
    await tester.pumpAndSettle();
    expect(find.text(empty), findsOneWidget);
    expect(tester.element(status), same(initialStatus));

    request = Completer<Map<String, dynamic>>();
    await tester.tap(find.text(button));
    await tester.pump();
    expect(find.text(empty), findsNothing);
    request.complete(reply([{'signed_in_at': '2026-12-04T14:00:00Z'}]));
    await tester.pumpAndSettle();
    String label(String input) {
      final context = tester.element(find.text(button));
      final stamp = DateTime.parse(input).toLocal();
      return '${MaterialLocalizations.of(context).formatMediumDate(stamp)} · '
          '${TimeOfDay.fromDateTime(stamp).format(context)}';
    }

    final initial = label('2026-12-04T14:00:00Z');
    final previousResponse = label('2026-12-05T14:00:00Z');
    expect(find.text(initial), findsOneWidget);
    expect(find.text('1 recorded sign-in loaded.'), findsOneWidget);
    request = Completer<Map<String, dynamic>>();
    await tester.tap(find.text(button));
    await tester.pump();
    request.completeError(StateError('fixture unavailable'));
    await tester.pumpAndSettle();
    expect(find.text('Recorded sign-ins couldn’t be loaded. Try again.'), findsOneWidget);
    expect(tester.element(status), same(initialStatus));
    expect(find.text(initial), findsNothing);

    request = Completer<Map<String, dynamic>>();
    await tester.tap(find.text(button));
    await tester.pump();
    request.complete({...reply([]), 'error': 'fixture incomplete'});
    await tester.pumpAndSettle();
    expect(find.text('Recorded sign-ins couldn’t be loaded. Try again.'), findsOneWidget);
    expect(find.text(empty), findsNothing);

    request = Completer<Map<String, dynamic>>();
    await tester.tap(find.text(button));
    await tester.pump();
    await show('replacement');
    request.complete(reply([{'signed_in_at': '2026-12-05T14:00:00Z'}]));
    await tester.pumpAndSettle();
    expect(find.text(initial), findsNothing);
    expect(find.text(previousResponse), findsNothing);
    expect(find.text(button), findsOneWidget);
  });
}
