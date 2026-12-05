final _uuid = RegExp(
  r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);
final _iso = RegExp(
  r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$',
  caseSensitive: false,
);
const _base = {'id', 'created_at', 'updated_at', 'current_session'};
const _extended = {..._base, 'last_refreshed_at', 'session_kind'};

bool _date(Object? value) =>
    value == null ||
    (value is String &&
        _iso.hasMatch(value) &&
        DateTime.tryParse(value) != null);

/// A pending or partial successful HTTP status is not an inventory receipt.
bool sessionInventoryEnvelopeConfirmed(
  int status,
  Map<String, dynamic> response,
) =>
    status == 200 && response.length == 1 && response['sessions'] is List;

/// UI field and current-session binding, not an authorization decision.
List<Map<String, dynamic>>? readSessionInventory(
  Map<String, dynamic> response,
  String activeId,
) {
  final rows = response['sessions'];
  if (response.length != 1 || rows is! List) return null;
  final own = activeId.toLowerCase();
  final seen = <String>{};
  final result = <Map<String, dynamic>>[];
  for (final row in rows) {
    if (row is! Map<String, dynamic>) return null;
    final id = row['id'];
    if (id is! String || id.length != 36 || !_uuid.hasMatch(id)) return null;
    final key = id.toLowerCase();
    final extended =
        row.containsKey('last_refreshed_at') || row.containsKey('session_kind');
    final allowed = extended ? _extended : _base;
    if (row.length != allowed.length ||
        !row.keys.every(allowed.contains) ||
        !seen.add(key) ||
        row['current_session'] != (key == own) ||
        !_date(row['created_at']) ||
        !_date(row['updated_at']))
      return null;
    if (extended &&
        (!_date(row['last_refreshed_at']) ||
            !const {
              'account',
              'connected_application',
            }.contains(row['session_kind'])))
      return null;
    result.add({...row, 'id': key});
  }
  return seen.contains(own) ? result : null;
}

bool sessionRevocationConfirmed(int status, String responseBody) =>
    status == 204 && responseBody.isEmpty;
