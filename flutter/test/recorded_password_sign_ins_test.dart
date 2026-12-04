import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/recorded_password_sign_ins.dart';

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
    expect(find.text(empty), findsNothing);
    await tester.tap(find.text(button));
    await tester.pump();
    request.complete(reply([]));
    await tester.pumpAndSettle();
    expect(find.text(empty), findsOneWidget);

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
