import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/account_operation_generation.dart';
import 'package:trillionai_identity/account_presentation_boundary.dart';

void main() {
  test(
    'a direct account replacement invalidates old work without sign-out',
    () {
      final presentation = AccountPresentationBoundary('first');
      final work = AccountOperationGeneration();
      final old = work.begin()!;
      expect(presentation.observe('first'), isFalse);
      expect(work.isCurrent(old), isTrue);

      if (presentation.observe('second')) work.invalidate();
      expect(work.isCurrent(old), isFalse);
      final current = work.begin()!;
      expect(presentation.observe('second'), isFalse);
      expect(work.isCurrent(current), isTrue);
    },
  );

  test('sign-out and a new account are distinct presentation boundaries', () {
    final presentation = AccountPresentationBoundary('first');
    expect(presentation.observe(null), isTrue);
    expect(presentation.observe(null), isFalse);
    expect(presentation.observe('first'), isTrue);
    expect(presentation.observe('first'), isFalse);
    expect(presentation.observe('second'), isTrue);
  });
}
