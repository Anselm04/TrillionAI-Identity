import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/native_recovery_completion.dart';

void main() {
  const password = 'valid replacement password';

  test('retry signs out without resubmitting a confirmed password', () async {
    var updates = 0;
    var revocations = 0;
    final recovery = NativeRecoveryCompletion(
      isCurrent: () => true,
      updatePassword: (value) async {
        expect(value, password);
        updates++;
      },
      signOut: () async {
        revocations++;
        if (revocations == 1) throw StateError('fixture provider diagnostic');
      },
    );
    await expectLater(
      recovery.complete(password: password, confirmation: password),
      throwsA(isA<RecoverySignOutUnconfirmed>()),
    );
    expect(recovery.passwordUpdated, isTrue);
    await recovery.complete();
    await recovery.complete();
    expect(updates, 1);
    expect(revocations, 2);
  });

  test(
    'a replacement session is never revoked by a late recovery write',
    () async {
      var current = true;
      final started = Completer<void>();
      final finish = Completer<void>();
      var revocations = 0;
      final recovery = NativeRecoveryCompletion(
        isCurrent: () => current,
        updatePassword: (_) async {
          started.complete();
          await finish.future;
        },
        signOut: () async {
          revocations++;
        },
      );
      final pending = recovery.complete(
        password: password,
        confirmation: password,
      );
      await started.future;
      await expectLater(recovery.complete(), throwsStateError);
      final denied = expectLater(
        pending,
        throwsA(isA<RecoverySignOutUnconfirmed>()),
      );
      current = false;
      finish.complete();
      await denied;
      await expectLater(
        recovery.complete(),
        throwsA(isA<RecoverySignOutUnconfirmed>()),
      );
      expect(revocations, 0);
    },
  );

  test('an unconfirmed update never initiates sign-out', () async {
    var revocations = 0;
    final recovery = NativeRecoveryCompletion(
      isCurrent: () => true,
      updatePassword: (_) async => throw StateError('fixture update failure'),
      signOut: () async {
        revocations++;
      },
    );
    await expectLater(
      recovery.complete(password: password, confirmation: password),
      throwsStateError,
    );
    expect(recovery.passwordUpdated, isFalse);
    expect(revocations, 0);
  });
}
