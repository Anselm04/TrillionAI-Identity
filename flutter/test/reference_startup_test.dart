import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/main.dart' as reference;

void main() {
  testWidgets(
    'unconfigured reference startup shows guidance and no sign-in',
    (tester) async {
      await reference.main();
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Identity sign-in is unavailable. Contact the product administrator.',
        ),
        findsOneWidget,
      );
      expect(find.byType(reference.IdentityScreen), findsNothing);
      expect(tester.takeException(), isNull);
    },
    skip:
        const String.fromEnvironment('SUPABASE_URL') != '' ||
        const String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY') != '',
  );
}
