import 'dart:async';

import 'package:http/http.dart' as http;

/// Bound the reference app's exact provider password and public recovery
/// mail POSTs. Supabase still owns credentials, PKCE and mail policy.
class PasswordGrantHttpClient extends http.BaseClient {
  PasswordGrantHttpClient(
    String providerUrl,
    this._inner, {
    Duration deadline = const Duration(seconds: 8),
    Duration recoveryMailDeadline = const Duration(seconds: 8),
  }) : _deadline = deadline,
       _recoveryMailDeadline = recoveryMailDeadline,
       _target = Uri.parse(
         '${providerUrl.replaceFirst(RegExp(r'/+$'), '')}'
         '/auth/v1/token?grant_type=password',
       );

  final http.Client _inner;
  final Duration _deadline;
  final Duration _recoveryMailDeadline;
  final Uri _target;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (request.method.toUpperCase() != 'POST') return _inner.send(request);
    final url = request.url;
    final passwordGrant = url == _target;
    final authPath = _target.path.substring(0, _target.path.lastIndexOf('/'));
    final recoveryMail =
        url.scheme == _target.scheme &&
        url.authority == _target.authority &&
        (url.path == '$authPath/recover' || url.path == '$authPath/resend');
    if (!passwordGrant && !recoveryMail) return _inner.send(request);
    if (request is! http.Request) {
      throw http.ClientException(
        'Unsupported provider authentication request.',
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
      passwordGrant ? _deadline : _recoveryMailDeadline,
      onTimeout: () {
        cancel();
        throw http.ClientException(
          passwordGrant
              ? 'Password sign-in provider unavailable.'
              : 'Provider email delivery could not be confirmed.',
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
