import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/signup_waitlist.dart';

void main() {
  test('waitlist input requires consent and sends only the exact contact address', () {
    expect(signupWaitlistRequest(' Applicant@Example.test ', true), {
      'email': 'applicant@example.test',
      'request_invite_contact': true,
    });
    expect(signupWaitlistRequest('applicant@example.test', false), isNull);
    expect(signupWaitlistRequest('no address', true), isNull);
    expect(signupWaitlistRequest('tēst@example.test', true), isNull);
  });

  testWidgets('submit once, accept only the fixed acknowledgement and clear input', (tester) async {
    final result = Completer<Map<String, dynamic>>();
    final calls = <Map<String, Object>>[];
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child:
      SignupWaitlist(submit: (body) { calls.add(body); return result.future; }),
    ))));
    final field = find.byType(TextField);
    final submit = find.widgetWithText(OutlinedButton, 'Request invitation');
    await tester.enterText(field, 'Applicant@example.test');
    await tester.tap(submit);
    await tester.pump();
    expect(calls, isEmpty);
    await tester.tap(find.byType(CheckboxListTile));
    await tester.tap(submit);
    await tester.pump();
    expect(tester.widget<OutlinedButton>(submit).onPressed, isNull);
    expect(calls.single, {'email':'applicant@example.test','request_invite_contact':true});
    result.complete({'message': signupWaitlistAcknowledgement});
    await tester.pumpAndSettle();
    expect(find.text(signupWaitlistAcknowledgement), findsOneWidget);
    expect(tester.widget<TextField>(field).controller?.text, isEmpty);
    expect(tester.widget<CheckboxListTile>(find.byType(CheckboxListTile)).value, false);
  });

  testWidgets('unknown and late outcomes do not show a success message', (tester) async {
    final result = Completer<Map<String, dynamic>>();
    var attempts = 0;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SignupWaitlist(submit: (_) async {
      attempts++;
      if (attempts == 1) return {'message': 'unexpected private response'};
      return result.future;
    }))));
    await tester.enterText(find.byType(TextField), 'applicant@example.test');
    await tester.tap(find.byType(CheckboxListTile));
    await tester.tap(find.widgetWithText(OutlinedButton, 'Request invitation'));
    await tester.pumpAndSettle();
    expect(find.text(signupWaitlistAcknowledgement), findsNothing);
    expect(find.text('unexpected private response'), findsNothing);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Request invitation'));
    await tester.pump();
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: Text('Signed out'))));
    result.complete({'message': signupWaitlistAcknowledgement});
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text(signupWaitlistAcknowledgement), findsNothing);
    expect(attempts, 2);
  });
}
