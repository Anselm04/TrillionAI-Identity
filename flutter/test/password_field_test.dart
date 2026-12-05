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

  testWidgets('clearing or replacing a controller masks the next entry', (tester) async {
    final first = TextEditingController(text: 'example password');
    final next = TextEditingController(text: 'separate example');
    addTearDown(first.dispose);
    addTearDown(next.dispose);
    Future<void> mount(TextEditingController controller) => tester.pumpWidget(MaterialApp(
      home: Scaffold(body: PasswordField(
        label: 'New password', controller: controller, isNewPassword: true,
      )),
    ));
    TextField field() => tester.widget<TextField>(find.byType(TextField));
    await mount(first);
    await tester.tap(find.byTooltip('Show new password'));
    await tester.pump();
    expect(field().obscureText, isFalse);
    first.clear();
    await tester.pump();
    expect(field().obscureText, isTrue);
    await tester.enterText(find.byType(TextField), 'another example');
    expect(field().obscureText, isTrue);
    await tester.tap(find.byTooltip('Show new password'));
    await tester.pump();
    expect(field().obscureText, isFalse);
    await mount(next);
    expect(field().obscureText, isTrue);
    expect(next.text, 'separate example');
    await tester.pumpWidget(const SizedBox.shrink());
    first.clear();
    next.clear();
    expect(tester.takeException(), isNull);
  });

  testWidgets('strength feedback updates for new passwords', (tester) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: PasswordField(
        label: 'New password', controller: controller, isNewPassword: true,
        showStrength: true,
      )),
    ));
    expect(find.byType(LinearProgressIndicator), findsNothing);
    await tester.enterText(find.byType(TextField), 'password1234');
    await tester.pump();
    final weak = tester.widget<LinearProgressIndicator>(find.byType(LinearProgressIndicator));
    expect(weak.value, lessThanOrEqualTo(0.25));
    expect(weak.semanticsLabel, startsWith('Estimated password strength: '));
    await tester.enterText(find.byType(TextField), 'harbor-echo-sycamore-moonlight-79');
    await tester.pump();
    final strong = tester.widget<LinearProgressIndicator>(find.byType(LinearProgressIndicator));
    expect(strong.value, greaterThanOrEqualTo(0.75));
    await tester.enterText(find.byType(TextField), '');
    await tester.pump();
    expect(find.byType(LinearProgressIndicator), findsNothing);
  });

}
