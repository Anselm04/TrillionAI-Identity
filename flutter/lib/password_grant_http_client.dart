import 'dart:async';

import 'package:http/http.dart' as http;

/// Deadline for the reference app's exact Supabase password grant only.
/// Supabase still verifies the credentials and owns session creation.
class PasswordGrantHttpClient extends http.BaseClient {
  PasswordGrantHttpClient(
    String providerUrl,
    this._inner, {
    Duration deadline = const Duration(seconds: 8),
  }) : _deadline = deadline,
       _target = Uri.parse(
         '${providerUrl.replaceFirst(RegExp(r'/+$'), '')}'
         '/auth/v1/token?grant_type=password',
       );

  final http.Client _inner;
  final Duration _deadline;
  final Uri _target;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (request.method.toUpperCase() != 'POST' || request.url != _target) {
      return _inner.send(request);
    }
    if (request is! http.Request) {
      throw http.ClientException(
        'Unsupported password grant request.',
        _target,
      );
    }
    final abort = Completer<void>();
    void cancel() {
      if (!abort.isCompleted) abort.complete();
    }

    if (request is http.AbortableRequest) {
      final trigger = request.abortTrigger;
      if (trigger != null) {
        unawaited(
          trigger.then<void>(
            (_) => cancel(),
            onError: (Object _, StackTrace __) => cancel(),
          ),
        );
      }
    }
    final grant =
        http.AbortableRequest('POST', request.url, abortTrigger: abort.future)
          ..followRedirects = false
          ..persistentConnection = request.persistentConnection
          ..headers.addAll(request.headers)
          ..bodyBytes = request.bodyBytes;
    Future<http.Response> read() async =>
        http.Response.fromStream(await _inner.send(grant));
    final result = await read().timeout(
      _deadline,
      onTimeout: () {
        cancel();
        throw http.ClientException(
          'Password sign-in provider unavailable.',
          _target,
        );
      },
    );
    return http.StreamedResponse(
      Stream.value(result.bodyBytes),
      result.statusCode,
      headers: result.headers,
      contentLength: result.contentLength,
      request: result.request,
      isRedirect: result.isRedirect,
      persistentConnection: result.persistentConnection,
      reasonPhrase: result.reasonPhrase,
    );
  }

  @override
  void close() => _inner.close();
}
