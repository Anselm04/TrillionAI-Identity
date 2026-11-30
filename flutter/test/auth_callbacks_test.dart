import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

void main() {
  test('preserves product verification and recovery app links', () {
    final links = AuthCallbacks(
      verificationUrl: 'https://product.example/account/verified',
      recoveryUrl: 'https://product.example/account/recovery',
    );
    expect(links.verificationUrl, 'https://product.example/account/verified');
    expect(links.recoveryUrl, 'https://product.example/account/recovery');
  });

  test('rejects untrusted or ambiguous callback configuration', () {
    for (final value in [
      '',
      'http://product.example/account/recovery',
      'app://product.example/account/recovery',
      'https://user@product.example/account/recovery',
      'https://product.example/',
      'https://product.example/account/*',
      'https://product.example/account/recovery?next=/',
      'https://product.example/account/recovery#fragment',
      'https://product.example/account/../recovery',
    ]) {
      expect(
        () => AuthCallbacks(
          verificationUrl: 'https://product.example/account/verified',
          recoveryUrl: value,
        ),
        throwsArgumentError,
        reason: value,
      );
    }
  });
}
