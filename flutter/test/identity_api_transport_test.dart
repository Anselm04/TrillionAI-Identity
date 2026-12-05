import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/identity_api.dart';

void main() {
  test('profile and release require an explicit HTTPS API origin', () {
    for (final url in [
      '',
      'http://auth.identity.invalid',
      'http://127.0.0.1:3000',
      'http://10.0.2.2:3000',
      'http://localhost:3000',
      'http://[::1]:3000',
    ]) {
      expect(() => resolveIdentityApiTarget(url, '/me', debugBuild: false),
          throwsStateError);
    }
    expect(
      resolveIdentityApiTarget('https://auth.identity.invalid:4443/', '/me',
          debugBuild: false),
      Uri.parse('https://auth.identity.invalid:4443/me'),
    );
  });

  test('cleartext in a debug build is limited to local development', () {
    for (final host in ['localhost', '127.0.0.1', '[::1]', '10.0.2.2']) {
      expect(
        resolveIdentityApiTarget('http://$host:3000', '/me', debugBuild: true),
        Uri.parse('http://$host:3000/me'),
      );
    }
    expect(
      () => resolveIdentityApiTarget('http://auth.identity.invalid', '/me',
          debugBuild: true),
      throwsStateError,
    );
  });

  test('origin validation rejects credentials, paths, and extra base fields', () {
    for (final url in [
      'https://name@auth.identity.invalid',
      'https://auth.identity.invalid/not-an-origin',
      'https://auth.identity.invalid/?mode=example',
      'https://auth.identity.invalid/#example',
      ' https://auth.identity.invalid',
      'https://',
      '/relative',
    ]) {
      expect(() => resolveIdentityApiTarget(url, '/me', debugBuild: false),
          throwsStateError);
    }
  });

  test('relative API paths preserve encoded query values without changing host',
      () {
    const base = 'https://auth.identity.invalid';
    final uri = resolveIdentityApiTarget(base, '/v1/organisations?after=a%2Bb',
        debugBuild: false);
    expect(uri.origin, base);
    expect(uri.path, '/v1/organisations');
    expect(uri.queryParameters, {'after': 'a+b'});
    for (final path in ['me', '/me#example']) {
      expect(() => resolveIdentityApiTarget(base, path, debugBuild: false),
          throwsArgumentError);
    }
  });
}
