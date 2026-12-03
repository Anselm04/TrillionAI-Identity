import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/profile_editor.dart';

Widget view(Key key, ProfileRequest request) =>
  MaterialApp(home: Scaffold(body: ProfileEditor(key: key, request: request)));

void main() {
  final field = find.byType(TextField);
  final save = find.widgetWithText(FilledButton, 'Save profile');

  testWidgets('loads the saved name before editing and permits an intentional clear', (tester) async {
    final first = Completer<Map<String, dynamic>>();
    final sent = <Object?>[];
    await tester.pumpWidget(view(const ValueKey('first'), (method, [body]) {
      if (method == 'GET') return first.future;
      expect(method, 'PATCH');
      sent.add(body);
      return Future.value({'message': 'Profile saved'});
    }));
    expect(tester.widget<TextField>(field).enabled, isFalse);
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    first.complete({'display_name': 'Te Awa'});
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(field).controller!.text, 'Te Awa');
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await tester.enterText(field, '');
    await tester.pump();
    expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(sent, [{'display_name': ''}]);
    expect(find.text('Profile saved.'), findsOneWidget);
  });

  testWidgets('malformed or failed load cannot overwrite the saved profile', (tester) async {
    var loads = 0;
    await tester.pumpWidget(view(const ValueKey('second'), (method, [body]) async {
      expect(method, 'GET');
      loads++;
      return loads == 1 ? {'display_name': 123} : {'display_name': 'Saved value'};
    }));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(field).enabled, isFalse);
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await tester.tap(find.text('Retry profile load'));
    await tester.pumpAndSettle();
    expect(loads, 2);
    expect(tester.widget<TextField>(field).controller!.text, 'Saved value');
  });

  testWidgets('a failed write keeps the edited value available for retry', (tester) async {
    var attempts = 0;
    await tester.pumpWidget(view(const ValueKey('retry'), (method, [body]) async {
      if (method == 'GET') return {'display_name': 'Saved value'};
      attempts++;
      expect(body, {'display_name': 'Edited value'});
      if (attempts == 1) throw StateError('Fixture rejection.');
      return {'message': 'Profile saved'};
    }));
    await tester.pumpAndSettle();
    await tester.enterText(field, '   Edited value   ');
    await tester.pump();
    expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(field).controller!.text, '   Edited value   ');
    expect(find.text('Could not save your profile. Please retry.'), findsOneWidget);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(attempts, 2);
    expect(tester.widget<TextField>(field).controller!.text, 'Edited value');
  });

  testWidgets('late load from former session cannot replace next account', (tester) async {
    final previous = Completer<Map<String, dynamic>>();
    await tester.pumpWidget(view(const ValueKey('old'), (_, [body]) => previous.future));
    await tester.pumpWidget(view(const ValueKey('new'), (_, [body]) async => {'display_name': 'New account'}));
    await tester.pumpAndSettle();
    previous.complete({'display_name': 'Former account'});
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(tester.widget<TextField>(field).controller!.text, 'New account');
  });
}
