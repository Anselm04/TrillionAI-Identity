import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/communication_preferences.dart';

Widget view(Key key, CommunicationPreferenceRequest request) => MaterialApp(
  home: Scaffold(body: CommunicationPreferences(key: key, request: request)),
);

void main() {
  final checkbox = find.byType(CheckboxListTile);
  final save = find.widgetWithText(FilledButton, 'Save communication preference');

  testWidgets('requires explicit opt-in and confirmed save', (tester) async {
    final initial = Completer<Map<String, dynamic>>();
    final sent = <Object?>[];
    await tester.pumpWidget(view(const ValueKey('first'), (method, [body]) {
      if (method == 'GET') return initial.future;
      expect(method, 'PATCH');
      sent.add(body);
      return Future.value({'optional_email_updates': true});
    }));
    expect(checkbox, findsNothing);
    initial.complete({'optional_email_updates': false});
    await tester.pumpAndSettle();
    expect(tester.widget<CheckboxListTile>(checkbox).value, isFalse);
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await tester.tap(checkbox);
    await tester.pumpAndSettle();
    expect(sent, isEmpty);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(sent, [{'optional_email_updates': true}]);
    expect(find.text('Communication preference saved.'), findsOneWidget);
  });

  testWidgets('uncertain save requires reload, and a late response stays in old session', (tester) async {
    final stale = Completer<Map<String, dynamic>>();
    await tester.pumpWidget(view(const ValueKey('old'), (_, [body]) => stale.future));
    await tester.pumpWidget(view(const ValueKey('current'), (method, [body]) async {
      return {'optional_email_updates': false};
    }));
    await tester.pumpAndSettle();
    stale.complete({'optional_email_updates': true});
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(tester.widget<CheckboxListTile>(checkbox).value, isFalse);
    await tester.tap(checkbox);
    await tester.pumpAndSettle();
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(checkbox, findsNothing);
    expect(find.text('Reload communication preferences'), findsOneWidget);
    expect(find.text('Communication preference saved.'), findsNothing);
  });
}
