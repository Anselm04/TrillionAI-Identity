import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'identity_api.dart';
import 'session_continuity.dart';

enum IdentityPolicyKind {
  terms('terms', 'accept_terms'),
  privacyNotice('privacy_notice', 'acknowledge_privacy_notice');

  const IdentityPolicyKind(this.wireName, this.action);
  final String wireName;
  final String action;
}

typedef LoadIdentityPolicy = Future<Uint8List> Function(IdentityPolicyKind kind, String version);

final _version = RegExp(r'^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$');
final _digest = RegExp(r'^[a-f0-9]{64}$');

class IdentityPolicyDocument {
  const IdentityPolicyDocument._(this.kind, this.version, this.documentSha256, this.recordedAt);
  final IdentityPolicyKind kind;
  final String version;
  final String documentSha256;
  final DateTime? recordedAt;

  static IdentityPolicyDocument _read(Object? input) {
    if (input is! Map<String, dynamic> ||
        input.length != 4 ||
        !const {'kind', 'version', 'document_sha256', 'recorded_at'}.every(input.containsKey)) {
      throw StateError('Invalid policy response.');
    }
    final name = input['kind'];
    final version = input['version'];
    final digest = input['document_sha256'];
    final recorded = input['recorded_at'];
    final stamp = recorded is String ? DateTime.tryParse(recorded) : null;
    if (version is! String || !_version.hasMatch(version) ||
        digest is! String || !_digest.hasMatch(digest) ||
        (recorded != null && stamp == null)) {
      throw StateError('Invalid policy response.');
    }
    final kind = switch (name) {
      'terms' => IdentityPolicyKind.terms,
      'privacy_notice' => IdentityPolicyKind.privacyNotice,
      _ => null,
    };
    if (kind == null) throw StateError('Invalid policy response.');
    return IdentityPolicyDocument._(kind, version, digest, stamp);
  }
}

class PreparedIdentityPolicy {
  const PreparedIdentityPolicy._(this.document, this.content, this.record);
  final IdentityPolicyDocument document;
  final String content;

  /// Invoke only after presenting [content] and receiving the user's action.
  final Future<DateTime> Function() record;
}

/// Product-supplied documents are bound to the server's digest and an active session.
class IdentityPolicyReceipts {
  const IdentityPolicyReceipts({
    required IdentityApi api,
    required Session expectedSession,
    required LoadIdentityPolicy loadDocument,
  }) : _api = api,
       _expectedSession = expectedSession,
       _loadDocument = loadDocument;

  final IdentityApi _api;
  final Session _expectedSession;
  final LoadIdentityPolicy _loadDocument;

  void _requireSession() {
    final session = _api.client.auth.currentSession;
    if (!sameIdentitySession(
      _expectedSession.accessToken, _expectedSession.user.id,
      session?.accessToken, session?.user.id,
    )) {
      throw StateError('The authentication session changed.');
    }
  }

  Future<Map<String, dynamic>> _send(String method, [Object? body]) async {
    _requireSession();
    final result = await _api.request(method, '/account/policy-receipts', body);
    _requireSession();
    return result;
  }

  Future<List<IdentityPolicyDocument>> current() async {
    final result = await _send('GET');
    final documents = result['documents'];
    if (documents is! List || documents.length > 2) throw StateError('Invalid policy response.');
    final parsed = documents.map(IdentityPolicyDocument._read).toList(growable: false);
    if (parsed.map((item) => item.kind).toSet().length != parsed.length) {
      throw StateError('Invalid policy response.');
    }
    return parsed;
  }

  Future<PreparedIdentityPolicy> prepare(IdentityPolicyKind kind) async {
    final matching = (await current()).where((item) => item.kind == kind);
    if (matching.isEmpty) throw StateError('No current policy is available.');
    final document = matching.single;
    final source = await _loadDocument(kind, document.version);
    if (source.isEmpty || source.length > 1024 * 1024) {
      throw StateError('The approved policy document is unavailable.');
    }
    final exact = Uint8List.fromList(source);
    if (sha256.convert(exact).toString() != document.documentSha256) {
      throw StateError('The policy document does not match the approved version.');
    }
    final content = utf8.decode(exact);
    _requireSession();
    return PreparedIdentityPolicy._(document, content, () async {
      final result = await _send('POST', {
        'kind': kind.wireName,
        'version': document.version,
        'document_sha256': document.documentSha256,
        'action': kind.action,
      });
      final receipt = IdentityPolicyDocument._read(result);
      final recordedAt = receipt.recordedAt;
      if (receipt.kind != kind || receipt.version != document.version ||
          receipt.documentSha256 != document.documentSha256 || recordedAt == null) {
        throw StateError('Policy acknowledgement could not be confirmed.');
      }
      return recordedAt;
    });
  }
}
