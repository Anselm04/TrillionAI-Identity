import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/trillionai_identity.dart';
import 'package:trillionai_identity/auth_callbacks.dart'
    show referenceAuthCallbacks;

void main() {
  test('preserves product verification and recovery app links', () {
    final links = AuthCallbacks(
      verificationUrl: 'https://product.example/account/verified',
      recoveryUrl: 'https://product.example/account/recovery',
    );
    expect(links.verificationUrl, 'https://product.example/account/verified');
    expect(links.recoveryUrl, 'https://product.example/account/recovery');
  });

  test('reference release requires both explicit app links', () {
    expect(
      () => referenceAuthCallbacks(
        verificationUrl: '',
        recoveryUrl: '',
        debugBuild: false,
      ),
      throwsArgumentError,
    );
    expect(
      referenceAuthCallbacks(
        verificationUrl: '',
        recoveryUrl: '',
        debugBuild: true,
      ),
      isNull,
    );
    for (final debug in [false, true]) {
      expect(
        () => referenceAuthCallbacks(
          verificationUrl: 'https://product.example/verified',
          recoveryUrl: '',
          debugBuild: debug,
        ),
        throwsArgumentError,
      );
    }
    final callbacks = referenceAuthCallbacks(
      verificationUrl: 'https://product.example/verified',
      recoveryUrl: 'https://product.example/reset',
      debugBuild: false,
    );
    expect(callbacks?.recoveryUrl, 'https://product.example/reset');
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
