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
