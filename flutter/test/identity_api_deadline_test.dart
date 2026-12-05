import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:trillionai_identity/identity_api.dart';

void main() {
  test('deadline covers stalled headers and aborts exactly one attempt', () async {
    var calls = 0;
    var aborted = false;
    final response = readAuthenticatedIdentityResponse('GET', (signal) {
      calls++;
      return signal.then((_) {
        aborted = true;
        throw StateError('closed fixture request');
      });
    }, deadline: const Duration(milliseconds: 30));
    await expectLater(response, throwsA(isA<IdentityRequestException>()
      .having((error) => error.status, 'status', 0)
      .having((error) => error.error, 'error', 'The Identity server took too long to respond.')));
    expect(calls, 1);
    expect(aborted, isTrue);
  });

  test('a partial write response never reports success or retries', () async {
    var calls = 0;
    var aborted = false;
    final body = StreamController<List<int>>();
    addTearDown(() async {
      if (!body.isClosed) await body.close();
    });
    final response = readAuthenticatedIdentityResponse('POST', (signal) async {
      calls++;
      unawaited(signal.then((_) {
        aborted = true;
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
    expect(aborted, isTrue);
  });

  test('a complete response is unchanged', () async {
    final response = await readAuthenticatedIdentityResponse('GET', (_) async =>
      http.StreamedResponse(Stream.value([123, 125]), 200));
    expect(response.statusCode, 200);
    expect(response.body, '{}');
  });
}
