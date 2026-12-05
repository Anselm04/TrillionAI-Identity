final _uuid = RegExp(
  r'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
  caseSensitive: false,
);
final _instant = RegExp(
  r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$',
);

String? supportReference(String input) {
  final value = input.trim().toLowerCase();
  return _uuid.hasMatch(value) ? value : null;
}

typedef SupportGrant = ({String id, DateTime expiry});

SupportGrant? supportGrant(Map<String, dynamic> data, DateTime now) {
  final rawId = data['grant_id'];
  final rawExpiry = data['expires_at'];
  if (data.length != 2 ||
      rawId is! String ||
      rawExpiry is! String ||
      !_instant.hasMatch(rawExpiry))
    return null;
  final id = supportReference(rawId);
  final expiry = DateTime.tryParse(rawExpiry);
  if (id == null ||
      expiry == null ||
      !expiry.isAfter(now) ||
      expiry.isAfter(now.add(const Duration(minutes: 11))))
    return null;
  return (id: id, expiry: expiry);
}

bool? supportAuthenticatorStatus(Map<String, dynamic> data) {
  final configured = data['authenticator_configured'];
  return data.length == 2 &&
          data['email_verified'] == true &&
          configured is bool
      ? configured
      : null;
}

bool confirmedSupportConsentResponse(int expected, int status, String body) =>
    ((expected == 200 || expected == 201) &&
        status == expected &&
        body.isNotEmpty) ||
    (expected == 204 && status == 204 && body.isEmpty);
