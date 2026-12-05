import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/owner_step_up_context.dart';

class _Verification {
  bool current = true;
  final events = <String>[];
  final provider = Completer<void>();
  final api = Completer<bool>();
  final apiStarted = Completer<void>();

  Future<bool> run() => confirmOwnerStepUp(
    isCurrent: () => current,
    verifyFactor: () {
      events.add('provider');
      return provider.future;
    },
    clearCode: () => events.add('clear'),
    confirmWithServer: () {
      events.add('server');
      apiStarted.complete();
      return api.future;
    },
  );
}

void main() {
  test('only a final 200 with the exact acknowledgement can confirm owner step-up', () {
    expect(ownerStepUpReceiptConfirmed(200, {'ok': true}), isTrue);
    for (final status in [201, 202, 204, 206]) {
      expect(ownerStepUpReceiptConfirmed(status, {'ok': true}), isFalse);
    }
    expect(ownerStepUpReceiptConfirmed(200, {'ok': true, 'pending': true}), isFalse);
    expect(ownerStepUpReceiptConfirmed(200, {'ok': false}), isFalse);
  });

  test('same context needs provider proof and explicit server confirmation', () async {
    final f = _Verification();
    final result = f.run();
    expect(f.events, ['provider']);
    f.provider.complete();
    await f.apiStarted.future;
    f.api.complete(true);
    expect(await result, isTrue);
    expect(f.events, ['provider', 'clear', 'server']);
  });

  test('inactive context cannot start verification', () async {
    final f = _Verification()..current = false;
    expect(await f.run(), isFalse);
    expect(f.events, isEmpty);
  });

  test('session change during verification does not touch the new form or API', () async {
    final f = _Verification();
    final result = f.run();
    f.current = false;
    f.provider.complete();
    expect(await result, isFalse);
    expect(f.events, ['provider']);
  });

  test('late server confirmation cannot report success after a session change', () async {
    final f = _Verification();
    final result = f.run();
    f.provider.complete();
    await f.apiStarted.future;
    f.current = false;
    f.api.complete(true);
    expect(await result, isFalse);
  });

  test('a server response without confirmation fails the UI operation', () async {
    final f = _Verification();
    final result = expectLater(f.run(), throwsStateError);
    f.provider.complete();
    await f.apiStarted.future;
    f.api.complete(false);
    await result;
  });
}
