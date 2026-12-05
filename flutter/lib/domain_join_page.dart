const _pageSize = 20;
final _uuid = RegExp(
  r'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);
final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
final _instant = RegExp(
  r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$',
);
bool _fields(dynamic value, List<String> keys) =>
    value is Map &&
    value.length == keys.length &&
    keys.every(value.containsKey);

String domainJoinReviewPath(String organisationId, String? after) {
  if (!_uuid.hasMatch(organisationId) ||
      (after != null && !_uuid.hasMatch(after))) {
    throw const FormatException('Invalid domain review scope.');
  }
  final query =
      Uri(
        queryParameters: {
          'limit': '$_pageSize',
          if (after != null) 'after': after,
        },
      ).query;
  return '/v1/organisations/$organisationId/domain-join-requests?$query';
}

typedef DomainJoinRequest = ({String id, String email, String requestedAt});
typedef DomainJoinPage = ({List<DomainJoinRequest> requests, String? next});
DomainJoinPage? validatedDomainJoinPage(
  Map<String, dynamic> data, {
  String? after,
}) {
  if (!_fields(data, ['requests', 'next'])) return null;
  final raw = data['requests'];
  if (raw is! List || raw.length > _pageSize) return null;
  final rows = <DomainJoinRequest>[];
  if (after != null && !_uuid.hasMatch(after)) return null;
  var previous = after?.toLowerCase() ?? '';
  for (final row in raw) {
    if (!_fields(row, ['request_id', 'email', 'requested_at'])) return null;
    final id = row['request_id'],
        email = row['email'],
        when = row['requested_at'];
    if (id is! String ||
        !_uuid.hasMatch(id) ||
        id.toLowerCase().compareTo(previous) <= 0 ||
        email is! String ||
        email.length > 254 ||
        !_email.hasMatch(email) ||
        when is! String ||
        !_instant.hasMatch(when) ||
        DateTime.tryParse(when) == null) {
      return null;
    }
    previous = id.toLowerCase();
    rows.add((id: id, email: email, requestedAt: when));
  }
  final next = data['next'];
  if (next == null && rows.length < _pageSize)
    return (requests: rows, next: null);
  if (next is! String || rows.length != _pageSize || rows.last.id != next)
    return null;
  return (requests: rows, next: next);
}
