import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:trillionai_identity/identity_api.dart';

void main() {
  test('deadline covers stalled headers and aborts exactly one attempt', () async {
    var calls = 0;
    final aborted = Completer<void>();
    final response = readIdentityHttpResponse('GET', (signal) {
      calls++;
      return signal.then((_) {
        aborted.complete();
        throw StateError('closed fixture request');
      });
    }, deadline: const Duration(milliseconds: 30));
    await expectLater(response, throwsA(isA<IdentityRequestException>()
      .having((error) => error.status, 'status', 0)
      .having((error) => error.error, 'error', 'The Identity server took too long to respond.')));
    expect(calls, 1);
    // The caller timeout and the transport's abort observation are separate
    // futures. Await cancellation explicitly rather than racing its callback.
    await aborted.future.timeout(const Duration(seconds: 2));
  });

  test('a partial write response never reports success or retries', () async {
    var calls = 0;
    final aborted = Completer<void>();
    final body = StreamController<List<int>>();
    addTearDown(() async {
      if (!body.isClosed) await body.close();
    });
    final response = readIdentityHttpResponse('POST', (signal) async {
      calls++;
      unawaited(signal.then((_) {
        aborted.complete();
        body.addError(StateError('closed fixture body'));
        unawaited(body.close());
      }));
      body.add([123]); // An incomplete JSON body.
      return http.StreamedResponse(body.stream, 200);
    }, deadline: const Duration(milliseconds: 30));
    await expectLater(response, throwsA(isA<IdentityRequestException>()
      .having((error) => error.status, 'status', 0)
      .having((error) => error.error, 'error', contains('Check the current state'))));
    expect(calls, 1);
    // The caller timeout and the transport's abort observation are separate
    // futures. Await cancellation explicitly rather than racing its callback.
    await aborted.future.timeout(const Duration(seconds: 2));
  });

  test('a timed-out email request keeps delivery uncertainty neutral', () async {
    var calls = 0;
    final aborted = Completer<void>();
    final response = readIdentityHttpResponse('POST', (signal) {
      calls++;
      return signal.then((_) {
        aborted.complete();
        throw StateError('closed fixture request');
      });
    }, deadline: const Duration(milliseconds: 30),
       timeoutMessage: 'Email delivery could not be confirmed.');
    await expectLater(response, throwsA(isA<IdentityRequestException>()
      .having((error) => error.status, 'status', 0)
      .having((error) => error.error, 'error', 'Email delivery could not be confirmed.')));
    await aborted.future.timeout(const Duration(seconds: 2));
    expect(calls, 1);
  });

  test('a complete response is unchanged', () async {
    final response = await readIdentityHttpResponse('GET', (_) async =>
      http.StreamedResponse(Stream.value([123, 125]), 200));
    expect(response.statusCode, 200);
    expect(response.body, '{}');
  });
}
