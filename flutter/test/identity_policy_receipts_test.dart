import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:trillionai_identity/trillionai_identity.dart';

class _PolicyApi extends IdentityApi {
  _PolicyApi(super.client, this.document);

  final Map<String, dynamic> document;
  final requests = <(String, String, Object?)>[];

  @override
  Future<Map<String, dynamic>> request(String method, String path, [Object? body]) async {
    requests.add((method, path, body));
    if (method == 'GET') return {'documents': [document]};
    return {...document, 'recorded_at': '2026-12-05T12:00:00Z'};
  }
}

Future<Session> _session(SupabaseClient provider, String sessionId) async {
  final payload = base64Url.encode(utf8.encode(jsonEncode({
    'session_id': sessionId,
    'exp': DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600,
  }))).replaceAll('=', '');
  final result = await provider.auth.recoverSession(jsonEncode({
    'access_token': 'e30.$payload.fixture',
    'token_type': 'bearer',
    'refresh_token': 'fixture-only',
    'user': {
      'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'aud': 'authenticated',
      'created_at': '2026-12-05T12:00:00Z',
      'app_metadata': <String, dynamic>{},
    },
  }));
  return result.session!;
}

void main() {
  test('approved bytes, explicit action and stable session are required', () async {
    final provider = SupabaseClient('https://auth.example.test', 'fixture-public-key',
      authOptions: const AuthClientOptions(autoRefreshToken: false));
    addTearDown(provider.dispose);
    final session = await _session(provider, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    final content = Uint8List.fromList(utf8.encode('Current notice.'));
    final digest = sha256.convert(content).toString();
    final api = _PolicyApi(provider, {
      'kind': 'privacy_notice', 'version': 'v2',
      'document_sha256': digest, 'recorded_at': null,
    });
    var wrongContent = true;
    final receipt = IdentityPolicyReceipts(api: api, expectedSession: session,
      loadDocument: (kind, version) async {
        expect(kind, IdentityPolicyKind.privacyNotice);
        expect(version, 'v2');
        return wrongContent ? Uint8List.fromList(utf8.encode('Different notice.')) : content;
      });
    await expectLater(receipt.prepare(IdentityPolicyKind.privacyNotice), throwsStateError);
    wrongContent = false;
    final prepared = await receipt.prepare(IdentityPolicyKind.privacyNotice);
    expect(prepared.content, 'Current notice.');
    expect(api.requests.map((call) => call.$1), ['GET', 'GET']);
    expect(await prepared.record(), DateTime.utc(2026, 12, 5, 12));
    expect(api.requests.last.$1, 'POST');
    expect(api.requests.last.$2, '/account/policy-receipts');
    expect(api.requests.last.$3, {
      'kind': 'privacy_notice', 'version': 'v2', 'document_sha256': digest,
      'action': 'acknowledge_privacy_notice',
    });
    await _session(provider, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    await expectLater(prepared.record(), throwsStateError);
    expect(api.requests, hasLength(3));
  });
}
