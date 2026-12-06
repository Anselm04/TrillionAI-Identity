final _uuid = RegExp(
  r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);
final _code = RegExp(r'^[A-Za-z0-9_-]{43}$');

({String id, String token, String expiresAt})? issuedInvitation(
  Map<String, dynamic> response,
) {
  final id = response['id'];
  final token = response['token'];
  final expiresAt = response['expiresAt'];
  if (id is! String ||
      id.length != 36 ||
      !_uuid.hasMatch(id) ||
      token is! String ||
      token.length != 43 ||
      !_code.hasMatch(token) ||
      expiresAt is! String)
    return null;
  final parsed = DateTime.tryParse(expiresAt);
  if (parsed == null || parsed.toUtc().toIso8601String() != expiresAt) {
    return null;
  }
  return (id: id, token: token, expiresAt: expiresAt);
}

bool acceptedInvitation(Map<String, dynamic> response) {
  final org = response['organisation_id'];
  return org is String && org.length == 36 && _uuid.hasMatch(org);
}
