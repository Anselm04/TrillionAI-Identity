import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/validation.dart';
void main() {
  group('registration validation', () {
    test('requires valid email', () => expect(registrationValidation('bad','longpassword123','longpassword123'),isNotNull));
    test('requires minimum length', () => expect(registrationValidation('a@example.com','short','short'),isNotNull));
    test('requires matching confirmation', () => expect(registrationValidation('a@example.com','longpassword123','wrongpassword123'),isNotNull));
    test('enforces the new-password limit in UTF-8 bytes', () {
      for (final input in [List.filled(72, 'x').join(), List.filled(36, 'é').join()]) {
        expect(registrationValidation('a@example.com', input, input), isNull);
        expect(registrationValidation('a@example.com', '${input}x', '${input}x'), isNotNull);
      }
    });
    test('accepts a valid account', () => expect(registrationValidation('a@example.com','longpassword123','longpassword123'),isNull));
  });
}
