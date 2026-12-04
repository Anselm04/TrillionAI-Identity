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
    test('counts supplementary Unicode characters only once at the minimum', () {
      for (final character in ['x', '🪵']) {
        final twelve = List.filled(12, character).join();
        final eleven = List.filled(11, character).join();
        expect(registrationValidation('a@example.com', twelve, twelve), isNull);
        expect(registrationValidation('a@example.com', eleven, eleven), contains('12'));
      }
    });
    test('accepts a valid account', () => expect(registrationValidation('a@example.com','longpassword123','longpassword123'),isNull));
  });
}
