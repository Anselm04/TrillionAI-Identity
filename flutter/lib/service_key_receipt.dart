final _uuid = RegExp(
  r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);
final _serviceKey = RegExp(r'^tai_sk_[0-9a-f]{64}$');

String? parseOneTimeServiceKey(Map<String, dynamic> row, String expectedName) {
  final id = row['id'];
  final key = row['secret'];
  final expires = row['expires_at'];
  final scopes = row['scopes'];
  if (!identical(row['one_time_display'], true) ||
      row['name'] != expectedName ||
      id is! String ||
      id.length != 36 ||
      !_uuid.hasMatch(id) ||
      key is! String ||
      key.length != 71 ||
      !_serviceKey.hasMatch(key) ||
      expires is! String ||
      scopes is! List ||
      scopes.length != 1 ||
      scopes.first != 'identity:service:read')
    return null;
  final expiry = DateTime.tryParse(expires);
  return expiry != null && expiry.toUtc().toIso8601String() == expires
      ? key
      : null;
}

final _hint = RegExp(r'^tai_sk_[0-9a-f]{8}$');
bool _isId(Object? value) =>
    value is String && value.length == 36 && _uuid.hasMatch(value);
bool _isDate(Object? value) =>
    value is String &&
    RegExp(r'^\d{4}-\d\d-\d\dT').hasMatch(value) &&
    DateTime.tryParse(value) != null;

({List<Map<String, dynamic>> credentials, String? cursor})?
readServiceCredentialPage(Map<String, dynamic> receipt, String? after) {
  final raw = receipt['credentials'], cursor = receipt['next_cursor'];
  if (receipt.length != 2 ||
      raw is! List ||
      raw.length > 100 ||
      (cursor != null && !_isId(cursor)))
    return null;
  final rows = <Map<String, dynamic>>[];
  var previous = after?.toLowerCase() ?? '';
  for (final row in raw) {
    if (row is! Map<String, dynamic> || row.length != 8 || !_isId(row['id']))
      return null;
    final name = row['name'], hint = row['secret_hint'], scopes = row['scopes'];
    if (name is! String ||
        name.trim().isEmpty ||
        name.length > 100 ||
        hint is! String ||
        hint.length != 15 ||
        !_hint.hasMatch(hint) ||
        scopes is! List ||
        scopes.length != 1 ||
        scopes[0] != 'identity:service:read' ||
        !_isDate(row['created_at']) ||
        !_isDate(row['expires_at']) ||
        (row['revoked_at'] != null && !_isDate(row['revoked_at'])) ||
        (row['last_used_at'] != null && !_isDate(row['last_used_at'])))
      return null;
    final key = (row['id'] as String).toLowerCase();
    if (key.compareTo(previous) <= 0) return null;
    previous = key;
    rows.add({
      'id': key,
      'name': name,
      'secret_hint': hint,
      'expires_at': row['expires_at'],
      'revoked_at': row['revoked_at'],
    });
  }
  if (cursor != null &&
      (rows.length != 100 || (cursor as String).toLowerCase() != previous))
    return null;
  return (credentials: rows, cursor: cursor as String?);
}
