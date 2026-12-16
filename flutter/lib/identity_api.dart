import 'public_identity_acknowledgement.dart';
import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart' show kDebugMode, visibleForTesting;
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';
import 'session_continuity.dart';
import 'session_inventory_receipt.dart';
import 'developer_client_receipt.dart';
import 'team_administration_receipt.dart';
import 'support_view_payload.dart';
import 'recovery_approval_receipt.dart';
import 'communication_preference_receipt.dart';
import 'profile_response_receipt.dart';
import 'owner_step_up_context.dart';
import 'recorded_password_sign_ins_receipt.dart';

const apiUrl = String.fromEnvironment('IDENTITY_API_URL',
    defaultValue: kDebugMode ? 'http://10.0.2.2:3000' : '');
final _invalidUrlCharacters = RegExp(r'[\s\\]');

/// Resolve only on the configured origin. Callers use the compiler mode
/// rather than an environment variable to authorize debug-only cleartext.
@visibleForTesting
Uri resolveIdentityApiTarget(String configuredUrl, String path,
    {required bool debugBuild}) {
  final base = Uri.tryParse(configuredUrl);
  if (base == null ||
      !base.hasAuthority ||
      base.host.isEmpty ||
      base.authority.contains('@') ||
      base.hasQuery ||
      base.hasFragment ||
      _invalidUrlCharacters.hasMatch(configuredUrl) ||
      (base.path.isNotEmpty && base.path != '/')) {
    throw StateError('Invalid Identity API base URL.');
  }
  final localDevelopment = debugBuild &&
      base.scheme == 'http' &&
      const ['localhost', '127.0.0.1', '::1', '10.0.2.2'].contains(base.host);
  if (base.scheme != 'https' && !localDevelopment) {
    throw StateError('Identity API requires HTTPS.');
  }
  if (!path.startsWith('/') ||
      path.startsWith('//') ||
      path.contains('#') ||
      _invalidUrlCharacters.hasMatch(path)) {
    throw ArgumentError('Invalid Identity API path.');
  }
  final target = base.resolve(path);
  if (target.scheme != base.scheme ||
      target.host != base.host ||
      target.port != base.port) {
    throw StateError('Cross-origin Identity API request rejected.');
  }
  return target;
}

class IdentityRequestException implements Exception {
  IdentityRequestException(this.status, this.error, this.data);
  final int status;
  final String error;
  final Map<String, dynamic> data;
  @override String toString() => error;
}

/// One deadline covers response headers and body; no second attempt is made.
@visibleForTesting
Future<http.Response> readIdentityHttpResponse(
  String method,
  Future<http.StreamedResponse> Function(Future<void> abortTrigger) send, {
  Duration deadline = const Duration(seconds: 30),
  String? timeoutMessage,
}) async {
  final abort = Completer<void>();
  Future<http.Response> read() async => http.Response.fromStream(await send(abort.future));
  return read().timeout(deadline, onTimeout: () {
    abort.complete();
    final readOnly = const {'GET', 'HEAD'}.contains(method.toUpperCase());
    throw IdentityRequestException(0, timeoutMessage ?? (readOnly
      ? 'The Identity server took too long to respond.'
      : 'The request timed out. Check the current state before retrying.'), {});
  });
}

class IdentityApi {
  IdentityApi(this.client);
  final SupabaseClient client;

  /// Unauthenticated endpoints only; never attaches an existing session token.
  Future<Map<String, dynamic>> publicPost(String path, Object body) async {
    const allowedPaths = {'/auth/passwordless/email', '/auth/passwordless/register', '/auth/waitlist'};
    if (!allowedPaths.contains(path)) throw ArgumentError('Unsupported public API path');
    final target = resolveIdentityApiTarget(apiUrl, path, debugBuild: kDebugMode);
    final response = await readIdentityHttpResponse('POST', (abortTrigger) {
      final req = http.AbortableRequest('POST', target, abortTrigger: abortTrigger);
      req.followRedirects = false;
      req.headers['Content-Type'] = 'application/json';
      req.body = jsonEncode(body);
      return req.send();
    }, deadline: const Duration(seconds: 20),
       timeoutMessage: path == '/auth/waitlist'
           ? 'Waitlist request could not be confirmed.'
           : 'Email delivery could not be confirmed.');
    Map<String, dynamic> data = {};
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) data = decoded;
    } catch (_) {
      if (response.statusCode >= 200 && response.statusCode < 300) {
        throw StateError('Invalid identity API response.');
      }
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw IdentityRequestException(response.statusCode,
        data['error']?.toString() ?? 'Request failed', data);
    }
    if (!confirmedPublicIdentityAcknowledgement(path,response.statusCode,data)) {
      throw StateError('Invalid identity API response.');
    }
    return data;
  }

  Future<Map<String, dynamic>> request(String method, String path,
      [Object? body]) => _request(method, path, body: body);

  Future<bool> readOwnerStepUp(Session expected) async {
    final active = client.auth.currentSession;
    if (!sameIdentitySession(expected.accessToken, expected.user.id,
        active?.accessToken, active?.user.id)) {
      throw StateError('Session changed. Please retry.');
    }
    await _request('GET', '/owner/ping', requireOwnerStepUpReceipt: true);
    return true;
  }

  Future<Map<String, dynamic>> readAccountSessions(Session expected) {
    final active = client.auth.currentSession;
    if (!sameIdentitySession(expected.accessToken, expected.user.id,
        active?.accessToken, active?.user.id)) {
      throw StateError('Session changed. Please retry.');
    }
    return _request('GET', '/account/sessions',
        requireSessionInventoryReceipt: true);
  }

  Future<Map<String, dynamic>> readRecordedPasswordSignIns(Session expected) {
    final active = client.auth.currentSession;
    if (!sameIdentitySession(expected.accessToken, expected.user.id,
        active?.accessToken, active?.user.id)) {
      throw StateError('Session changed. Please retry.');
    }
    return _request('GET', '/account/recorded-password-sign-ins',
        requireRecordedPasswordSignInsReceipt: true);
  }

  Future<void> revokeAccountSession(String id) async {
    await _request('DELETE', '/account/sessions/' + Uri.encodeComponent(id),
      requireRevocationReceipt: true);
  }

  Future<Map<String, dynamic>> requestDeveloperMutation(
      String method, String path, int expectedStatus, [Object? body]) {
    if (!((method == 'POST' && expectedStatus == 201) ||
          (method == 'DELETE' && expectedStatus == 204))) {
      throw ArgumentError('Unsupported developer registry receipt status.');
    }
    return _request(method, path, body: body, developerReceiptStatus: expectedStatus);
  }

  Future<Map<String, dynamic>> requestTeamMutation(
      String method, String path, int expectedStatus, [Object? body]) {
    if (!((method == 'POST' && expectedStatus == 201) ||
          ((method == 'PATCH' || method == 'DELETE') && expectedStatus == 204))) {
      throw ArgumentError('Unsupported team administration receipt status.');
    }
    return _request(method, path, body: body, teamReceiptStatus: expectedStatus);
  }

  Future<Map<String, dynamic>> requestSupportConsent({required bool revoke}) {
    return _request(revoke ? 'DELETE' : 'POST', '/account/support-view',
        body: revoke ? null : {'confirmation':'ALLOW_READ_ONLY_SUPPORT'},
        supportConsentStatus: revoke ? 204 : 201);
  }

  Future<Map<String, dynamic>> readSupportView(String grantId) =>
      _request('POST','/owner/support-view/read',
          body:{'grant_id':grantId},supportConsentStatus:200);

  Future<Map<String, dynamic>> requestRecoveryReview(
      String method,String path,int expectedStatus,[Object? body]) =>
      _request(method,path,body:body,recoveryExpectedStatus:expectedStatus);

  Future<Map<String, dynamic>> requestCommunicationPreferences(String method, [Object? body]) {
    if (method != 'GET' && method != 'PATCH') throw ArgumentError('Unsupported preference request.');
    return _request(method, '/account/communication-preferences', body: body, requirePreferenceReceipt: true);
  }

  Future<Map<String, dynamic>> requestAccountProfile(String method, [Object? body]) {
    if (method != 'GET' && method != 'PATCH') throw ArgumentError('Unsupported profile request.');
    return _request(method, '/account/profile', body: body, requireProfileReceipt: true);
  }

  Future<Map<String, dynamic>> _request(String method, String path,
      {Object? body, bool requireRevocationReceipt = false,
       int? developerReceiptStatus, int? teamReceiptStatus, int? supportConsentStatus,
       int? recoveryExpectedStatus, bool requirePreferenceReceipt = false,
       bool requireProfileReceipt = false,
       bool requireSessionInventoryReceipt = false,
       bool requireOwnerStepUpReceipt = false,
       bool requireRecordedPasswordSignInsReceipt = false}) async {
    final started = client.auth.currentSession;
    final token = started?.accessToken;
    if (token == null) throw StateError('Please sign in.');
    final target = resolveIdentityApiTarget(apiUrl, path, debugBuild: kDebugMode);
    final response = await readIdentityHttpResponse(method, (abortTrigger) {
      final req = http.AbortableRequest(method, target, abortTrigger: abortTrigger);
      req.followRedirects = false;
      req.headers.addAll({
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
      });
      if (body != null) req.body = jsonEncode(body);
      return req.send();
    });
    if (requireRevocationReceipt &&
        !sessionRevocationConfirmed(response.statusCode, response.body)) {
      throw StateError('Session revocation could not be verified. Reload sessions before trying again.');
    }
    if (developerReceiptStatus != null && !developerMutationReceiptConfirmed(
        developerReceiptStatus, response.statusCode, response.body)) {
      throw StateError('The application registry response could not be verified.');
    }
    if (teamReceiptStatus != null && !confirmedTeamMutation(
        teamReceiptStatus, response.statusCode, response.body)) {
      throw StateError('The team change could not be confirmed. Refresh before trying again.');
    }
    if (supportConsentStatus != null && !confirmedSupportConsentResponse(
        supportConsentStatus, response.statusCode, response.body)) {
      throw StateError('The support consent change could not be confirmed.');
    }
    if (recoveryExpectedStatus != null && !recoveryReceiptStatus(
        recoveryExpectedStatus, response.statusCode, response.body)) {
      throw StateError('The recovery operation could not be confirmed.');
    }
    final decoded = response.statusCode == 204 && response.body.trim().isEmpty ? <String,dynamic>{} : jsonDecode(response.body);
    final data = decoded is Map<String, dynamic>
        ? decoded : <String, dynamic>{};
    // Discard late response data after sign-out or a different login session.
    // Supabase Auth remains solely responsible for refreshing credentials.
    final latest = client.auth.currentSession;
    if (!sameIdentitySession(token, started?.user.id,
        latest?.accessToken, latest?.user.id)) {
      throw StateError('Session changed. Please retry.');
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw IdentityRequestException(response.statusCode,
        data['error']?.toString() ?? 'Request failed', data);
    }
    if (requirePreferenceReceipt && confirmedOptionalEmailPreference(response.statusCode, data) == null) {
      throw StateError('The communication preference could not be confirmed.');
    }
    if (requireProfileReceipt && confirmedProfileName(response.statusCode, data) == null) {
      throw StateError('The profile response could not be confirmed.');
    }
    if (requireSessionInventoryReceipt &&
        !sessionInventoryEnvelopeConfirmed(response.statusCode, data)) {
      throw StateError('Session inventory could not be verified.');
    }
    if (requireOwnerStepUpReceipt &&
        !ownerStepUpReceiptConfirmed(response.statusCode, data)) {
      throw StateError('Privileged access not confirmed.');
    }
    if (requireRecordedPasswordSignInsReceipt &&
        confirmedRecordedPasswordSignIns(response.statusCode, data) == null) {
      throw StateError('The recorded sign-ins response could not be confirmed.');
    }
    return data;
  }
}
