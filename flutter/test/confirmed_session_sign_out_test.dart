import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/confirmed_session_sign_out.dart';

void main() {
  test('other-session confirmation preserves the current session', () async {
    var clears = 0;
    final result = await confirmScopedSessionSignOut(
      scope: 'others',
      isCurrent: () => true,
      request: (scope) async => {'scope': scope},
      clearLocal: () async {
        clears++;
      },
    );
    expect(result, ConfirmedSessionSignOut.otherSessions);
    expect(clears, 0);
  });

  test('a late global result never clears a replacement login', () async {
    var current = true;
    var clears = 0;
    final response = Completer<Map<String, dynamic>>();
    final pending = confirmScopedSessionSignOut(
      scope: 'global',
      isCurrent: () => current,
      request: (_) => response.future,
      clearLocal: () async {
        clears++;
      },
    );
    current = false;
    response.complete({'scope': 'global'});
    expect(await pending, ConfirmedSessionSignOut.superseded);
    expect(clears, 0);
  });

  test(
    'wrong scope fails closed and local clear failure remains unconfirmed',
    () async {
      var clears = 0;
      await expectLater(
        confirmScopedSessionSignOut(
          scope: 'global',
          isCurrent: () => true,
          request: (_) async => {'scope': 'others'},
          clearLocal: () async {
            clears++;
          },
        ),
        throwsStateError,
      );
      expect(clears, 0);
      expect(
        await confirmScopedSessionSignOut(
          scope: 'global',
          isCurrent: () => true,
          request: (scope) async => {'scope': scope},
          clearLocal: () async {
            throw StateError('synthetic local storage error');
          },
        ),
        ConfirmedSessionSignOut.serverConfirmedLocalUnconfirmed,
      );
    },
  );
}
