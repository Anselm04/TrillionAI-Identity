import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Do not display or log platform exception details from a credential store.
class IdentityCredentialStorageUnavailable implements Exception {
  const IdentityCredentialStorageUnavailable();
  @override
  String toString() => 'Identity credential storage is unavailable.';
}

const _nativeStore = FlutterSecureStorage(
  aOptions: AndroidOptions(
    resetOnError: false,
    storageNamespace: 'trillionai.identity.v1',
  ),
  iOptions: IOSOptions(
    accessibility: KeychainAccessibility.unlocked_this_device,
    synchronizable: false,
  ),
);
const _legacyVerifierKey = 'supabase.auth.token-code-verifier';

/// Keep existing web/desktop behavior. Android and iOS do not fall back to
/// unprotected preference storage for either the session or PKCE verifier.
Future<FlutterAuthClientOptions> identityFlutterAuthOptions(
  String projectUrl, {
  bool rememberSession = true,
}) {
  if (kIsWeb ||
      (defaultTargetPlatform != TargetPlatform.android &&
          defaultTargetPlatform != TargetPlatform.iOS)) {
    return Future.value(const FlutterAuthClientOptions());
  }
  return _nativeAuthOptions(projectUrl, rememberSession: rememberSession);
}

Future<FlutterAuthClientOptions> _nativeAuthOptions(
  String projectUrl, {
  required bool rememberSession,
}) async {
  final project = Uri.tryParse(projectUrl);
  if (project == null ||
      project.scheme != 'https' ||
      project.host.isEmpty ||
      project.authority.contains('@') ||
      project.hasQuery ||
      project.hasFragment) {
    throw ArgumentError('Native Identity requires an unambiguous HTTPS provider URL.');
  }
  final namespace = 'trillionai.identity.v1.${Uri.encodeComponent(
    project.toString().replaceFirst(RegExp(r'/+$'), ''),
  )}';
  final sessionStorage = _SessionStore(namespace);
  try {
    // Confirm the protected store is readable before Auth can restore state.
    await sessionStorage.initialize();
    if (!rememberSession) {
      // A previous remembered session for this project must not be restored
      // if the host deliberately selects process-only authentication.
      await sessionStorage.removePersistedSession();
      if (await sessionStorage.hasAccessToken()) {
        throw const IdentityCredentialStorageUnavailable();
      }
    }
    final preferences = await SharedPreferences.getInstance();
    await preferences.reload();
    // These identifiers are from the pinned Supabase and GoTrue defaults.
    final legacySessionKey = 'sb-${project.host.split('.').first}-auth-token';
    for (final key in [legacySessionKey, _legacyVerifierKey]) {
      if (preferences.containsKey(key) && !await preferences.remove(key)) {
        throw const IdentityCredentialStorageUnavailable();
      }
    }
    await preferences.reload();
    if (preferences.containsKey(legacySessionKey) ||
        preferences.containsKey(_legacyVerifierKey)) {
      throw const IdentityCredentialStorageUnavailable();
    }
  } catch (_) {
    throw const IdentityCredentialStorageUnavailable();
  }
  return FlutterAuthClientOptions(
    localStorage: rememberSession ? sessionStorage : const EmptyLocalStorage(),
    pkceAsyncStorage: _PkceStore(namespace),
  );
}

Future<T> _protect<T>(Future<T> Function() operation) async {
  try {
    return await operation();
  } catch (_) {
    throw const IdentityCredentialStorageUnavailable();
  }
}

// Supabase dispatches auth persistence asynchronously. Keep each session
// operation ordered so a pending save cannot finish after a later removal.
class _SessionStore extends LocalStorage {
  _SessionStore(String namespace) : _key = '$namespace.session';
  final String _key;
  Future<void> _tail = Future.value();

  Future<T> _ordered<T>(Future<T> Function() operation) {
    final result = _tail.then((_) => _protect(operation));
    _tail = result.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return result;
  }

  @override
  Future<void> initialize() async {
    await hasAccessToken();
  }

  @override
  Future<String?> accessToken() => _ordered(() => _nativeStore.read(key: _key));

  @override
  Future<bool> hasAccessToken() async => (await accessToken()) != null;

  @override
  Future<void> persistSession(String value) =>
      _ordered(() => _nativeStore.write(key: _key, value: value));

  @override
  Future<void> removePersistedSession() =>
      _ordered(() => _nativeStore.delete(key: _key));
}

class _PkceStore extends GotrueAsyncStorage {
  _PkceStore(this._namespace);
  final String _namespace;

  String _key(String key) => '$_namespace.pkce.${Uri.encodeComponent(key)}';

  @override
  Future<String?> getItem({required String key}) =>
      _protect(() => _nativeStore.read(key: _key(key)));

  @override
  Future<void> removeItem({required String key}) =>
      _protect(() => _nativeStore.delete(key: _key(key)));

  @override
  Future<void> setItem({required String key, required String value}) =>
      _protect(() => _nativeStore.write(key: _key(key), value: value));
}
