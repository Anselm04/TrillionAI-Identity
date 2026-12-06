import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/identity_operation_status.dart';

void main() {
  testWidgets('keeps account feedback in one live region', (tester) async {
    const key = ValueKey('identity-status');
    Future<void> show(String message) => tester.pumpWidget(
      MaterialApp(
        home: Center(
          child: IdentityOperationStatus(key: key, message: message),
        ),
      ),
    );
    final region = find.descendant(
      of: find.byKey(key),
      matching: find.byType(Semantics),
    );

    await show('');
    final initialRegion = tester.element(region);
    expect(tester.widget<Semantics>(region).properties.liveRegion, isTrue);
    expect(find.text('Account updated.'), findsNothing);

    await show('Account updated.');
    expect(tester.element(region), same(initialRegion));
    expect(tester.widget<Semantics>(region).properties.liveRegion, isTrue);
    expect(find.text('Account updated.'), findsOneWidget);
  });
}
