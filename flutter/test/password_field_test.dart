import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show AutofillHints;
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/password_field.dart';

void main() {
  testWidgets('password starts masked and retains its value when revealed', (tester) async {
    final controller = TextEditingController(text: 'example password');
    addTearDown(controller.dispose);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: PasswordField(
        label: 'New password', controller: controller, isNewPassword: true,
      )),
    ));

    TextField field() => tester.widget<TextField>(find.byType(TextField));
    expect(field().obscureText, isTrue);
    expect(field().autofillHints, [AutofillHints.newPassword]);
    await tester.tap(find.byTooltip('Show new password'));
    await tester.pump();
    expect(field().obscureText, isFalse);
    await tester.tap(find.byTooltip('Hide new password'));
    await tester.pump();
    expect(field().obscureText, isTrue);
    expect(controller.text, 'example password');
  });
}
