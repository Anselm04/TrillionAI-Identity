import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/flutter_auth_project.dart';

void main() {
  test(
    'the Flutter reference app requires HTTPS and preserves trusted paths',
    () {
      expect(
        resolveFlutterAuthProject(
          'https://host.example/gateway/',
          allowDebugLoopback: false,
        ),
        'https://host.example/gateway',
      );
      for (final input in [
        'http://host.example',
        'http://127.0.0.1:54321',
        'https://user@host.example',
        'https://host.example?key=example',
        'https://host.example#details',
        'https:///host.example',
        'https://host.example:65536',
        'https://host.example\\other',
        'ftp://host.example',
      ]) {
        expect(
          () => resolveFlutterAuthProject(input, allowDebugLoopback: false),
          throwsArgumentError,
        );
      }
    },
  );

  test('explicit debug loopback does not enable any remote plaintext host', () {
    for (final input in [
      'http://localhost:54321',
      'http://127.0.0.1:54321',
      'http://[::1]:54321',
    ]) {
      expect(resolveFlutterAuthProject(input, allowDebugLoopback: true), input);
    }
    expect(
      () => resolveFlutterAuthProject(
        'http://localhost.remote.example',
        allowDebugLoopback: true,
      ),
      throwsArgumentError,
    );
  });
}
