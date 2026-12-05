String? confirmedProfileName(int status, Object? data) {
  if (status != 200 || data is! Map) return null;
  final name = data['display_name'];
  return name is String && name.length <= 80 ? name : null;
}
