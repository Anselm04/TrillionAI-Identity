import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show AutofillHints;
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/identity_credential_fields.dart';

void main() {
  testWidgets('credential groups use distinct password-manager hints', (
    tester,
  ) async {
    final email = TextEditingController();
    final password = TextEditingController();
    final confirmation = TextEditingController();
    for (final controller in [email, password, confirmation]) {
      addTearDown(controller.dispose);
    }
    Future<void> show({required bool registration}) => tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: IdentityCredentialFields(
            key: ValueKey(registration),
            email: email,
            password: password,
            confirmation: confirmation,
            registration: registration,
          ),
        ),
      ),
    );

    List<TextField> fields() =>
        tester.widgetList<TextField>(find.byType(TextField)).toList();
    void checkGroup() {
      final group = tester.widget<AutofillGroup>(find.byType(AutofillGroup));
      expect(group.onDisposeAction, AutofillContextAction.cancel);
      expect(fields().first.keyboardType, TextInputType.emailAddress);
      expect(fields().first.autofillHints, [AutofillHints.username]);
    }

    await show(registration: false);
    checkGroup();
    expect(fields().length, 2);
    expect(fields().last.autofillHints, [AutofillHints.password]);

    await show(registration: true);
    checkGroup();
    expect(fields().length, 3);
    for (final input in fields().skip(1)) {
      expect(input.autofillHints, [AutofillHints.newPassword]);
      expect(input.obscureText, isTrue);
    }
  });
}
