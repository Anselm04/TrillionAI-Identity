import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/observe_native_auth.dart';

void main() {
  test(
    'stream errors are handled without impersonating a session event',
    () async {
      final source = StreamController<String>(sync: true);
      final observations = <String>[];
      final subscription = observeNativeAuth(
        source.stream,
        onData: observations.add,
        onUnavailable: () => observations.add('unavailable'),
      );
      source.add('verified session');
      source.addError(StateError('fixture private provider diagnostic'));
      source.add('later verified session');
      expect(observations, [
        'verified session',
        'unavailable',
        'later verified session',
      ]);
      await subscription.cancel();
      await source.close();
    },
  );
}
