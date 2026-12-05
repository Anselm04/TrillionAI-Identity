/// The history endpoint has one completed status and projects dates only.
List<DateTime>? confirmedRecordedPasswordSignIns(int status, Object? value) {
  return status == 200 ? recordedPasswordSignInDates(value) : null;
}

List<DateTime>? recordedPasswordSignInDates(Object? value) {
  if (value is! Map ||
      value.length != 3 ||
      value['source'] != 'identity_api_password' ||
      value['days'] != 30) {
    return null;
  }
  final entries = value['entries'];
  if (entries is! List || entries.length > 25) return null;
  final result = <DateTime>[];
  for (final row in entries) {
    final stamp = row is Map && row.length == 1 ? row['signed_in_at'] : null;
    final date = stamp is String ? DateTime.tryParse(stamp) : null;
    if (date == null) return null;
    result.add(date.toLocal());
  }
  return result;
}
