import 'dart:convert';

/// Classifies recognizable Supabase server keys; never validates tokens.
bool isPrivilegedSupabaseKey(String input) {
  final key = input.trim();
  if (key.startsWith('sb_secret_')) return true;
  final parts = key.split('.');
  if (parts.length != 3 ||
      parts[1].length > 8192 ||
      !RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(parts[1])) {
    return false;
  }
  try {
    final payload = jsonDecode(
      utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
    );
    if (payload is! Map<String, dynamic>) return false;
    return payload['role'] == 'service_role' ||
        payload['role'] == 'supabase_admin';
  } on FormatException {
    return false;
  }
}
