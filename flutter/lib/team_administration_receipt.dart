final _uuid = RegExp(
  r'^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$',
  caseSensitive: false,
);
const _roles = {'owner', 'admin', 'staff', 'customer'};
const _statuses = {'active', 'invited', 'suspended'};

bool _id(Object? value) =>
    value is String && value.length == 36 && _uuid.hasMatch(value);
bool _name(Object? value) =>
    value is String && value.trim().isNotEmpty && value.length <= 200;

bool confirmedTeamMutation(int expected, int status, String body) =>
    (expected == 201 && status == 201 && body.isNotEmpty) ||
    (expected == 204 && status == 204 && body.isEmpty);

bool confirmedTeamCreation(Map<String, dynamic> receipt, String expectedName) {
  final row = receipt['organisation'];
  return receipt.length == 2 &&
      receipt['role'] == 'owner' &&
      row is Map<String, dynamic> &&
      row.length == 2 &&
      _id(row['id']) &&
      row['name'] == expectedName;
}

List<Map<String, dynamic>>? readTeamOrganisations(
  Map<String, dynamic> receipt,
) {
  final raw = receipt['organisations'];
  if (receipt.length != 1 || raw is! List) return null;
  final rows = <Map<String, dynamic>>[];
  final seen = <String>{};
  for (final row in raw) {
    if (row is! Map<String, dynamic> ||
        row.length != 3 ||
        !_id(row['id']) ||
        !_name(row['name']) ||
        !_roles.contains(row['role']))
      return null;
    final key = (row['id'] as String).toLowerCase();
    if (!seen.add(key)) return null;
    rows.add({...row, 'id': key});
  }
  return rows;
}

({List<Map<String, dynamic>> members, String? cursor})? readTeamMembers(
  Map<String, dynamic> receipt,
  String? after,
) {
  final raw = receipt['members'], cursor = receipt['next_cursor'];
  if (receipt.length != 2 ||
      raw is! List ||
      raw.length > 100 ||
      (cursor != null && !_id(cursor)))
    return null;
  final rows = <Map<String, dynamic>>[];
  var previous = after?.toLowerCase() ?? '';
  for (final row in raw) {
    if (row is! Map<String, dynamic> ||
        row.length != 4 ||
        !_id(row['user_id']) ||
        !_roles.contains(row['role']) ||
        !_statuses.contains(row['status']))
      return null;
    final created = row['created_at'];
    if (created is! String || DateTime.tryParse(created) == null) return null;
    final key = (row['user_id'] as String).toLowerCase();
    if (key.compareTo(previous) <= 0) return null;
    previous = key;
    rows.add({...row, 'user_id': key});
  }
  if (cursor != null &&
      (rows.length != 100 || (cursor as String).toLowerCase() != previous))
    return null;
  return (members: rows, cursor: cursor as String?);
}
