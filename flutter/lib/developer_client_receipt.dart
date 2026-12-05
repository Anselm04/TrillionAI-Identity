final _uuid = RegExp(
  r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);

bool registeredDeveloperClient(
  Map<String, dynamic> receipt,
  String name,
  String type,
  List<String> callbacks,
) {
  final id = receipt['id'];
  final redirects = receipt['redirect_uris'];
  return receipt.length == 4 &&
      id is String &&
      id.length == 36 &&
      _uuid.hasMatch(id) &&
      receipt['name'] == name &&
      (type == 'public' || type == 'confidential') &&
      receipt['client_type'] == type &&
      redirects is List &&
      redirects.length == callbacks.length &&
      Iterable<int>.generate(
        callbacks.length,
      ).every((index) => redirects[index] == callbacks[index]);
}

bool developerMutationReceiptConfirmed(int expected, int status, String body) {
  if (expected == 201) return status == 201 && body.isNotEmpty;
  return expected == 204 && status == 204 && body.isEmpty;
}

bool _id(Object? value) =>
    value is String && value.length == 36 && _uuid.hasMatch(value);

bool _date(Object? value) =>
    value is String &&
    RegExp(r'^\d{4}-\d\d-\d\dT').hasMatch(value) &&
    DateTime.tryParse(value) != null;

bool _callback(Object? value) {
  if (value is! String ||
      value.length > 2048 ||
      RegExp(r'[\s*\\]').hasMatch(value)) {
    return false;
  }
  final uri = Uri.tryParse(value);
  if (uri == null ||
      uri.scheme != 'https' ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      value.contains('#'))
    return false;
  const reserved = {'state', 'code', 'error', 'error_description', 'error_uri'};
  try {
    return uri.queryParametersAll.entries.every(
      (entry) => !reserved.contains(entry.key) && entry.value.length == 1,
    );
  } on FormatException {
    return false;
  }
}

({List<Map<String, dynamic>> clients, String? cursor})? readDeveloperClients(
  Map<String, dynamic> receipt,
  String? after,
) {
  final rows = receipt['clients'];
  final cursor = receipt['next_cursor'];
  if (receipt.length != 2 ||
      rows is! List ||
      rows.length > 100 ||
      (cursor != null && !_id(cursor)))
    return null;
  var previous = after?.toLowerCase() ?? '';
  final clients = <Map<String, dynamic>>[];
  for (final row in rows) {
    if (row is! Map<String, dynamic> || row.length != 6) return null;
    final id = row['id'],
        name = row['name'],
        type = row['client_type'],
        redirects = row['redirect_uris'];
    if (!_id(id) ||
        name is! String ||
        name.trim().isEmpty ||
        name.length > 100 ||
        (type != 'public' && type != 'confidential') ||
        redirects is! List ||
        redirects.isEmpty ||
        redirects.length > 10 ||
        !redirects.every(_callback) ||
        redirects.toSet().length != redirects.length ||
        !_date(row['created_at']) ||
        (row['revoked_at'] != null && !_date(row['revoked_at'])))
      return null;
    final key = (id as String).toLowerCase();
    if (key.compareTo(previous) <= 0) return null;
    previous = key;
    clients.add({...row, 'id': key});
  }
  if (cursor != null &&
      (clients.length != 100 || (cursor as String).toLowerCase() != previous))
    return null;
  return (clients: clients, cursor: cursor as String?);
}

List<Map<String, dynamic>>? readDeveloperOrganisations(
  Map<String, dynamic> receipt,
) {
  final rows = receipt['organisations'];
  if (rows is! List) return null;
  final choices = <Map<String, dynamic>>[];
  final seen = <String>{};
  for (final row in rows) {
    if (row is! Map<String, dynamic> ||
        !_id(row['id']) ||
        row['name'] is! String ||
        row['role'] is! String)
      return null;
    if (row['role'] != 'owner' && row['role'] != 'admin') continue;
    final id = (row['id'] as String).toLowerCase();
    if (!seen.add(id)) return null;
    choices.add({'id': id, 'name': row['name'], 'role': row['role']});
  }
  return choices;
}
