import 'dart:convert';

enum SupabaseClientKeyKind { publicKey, privileged, unsupported }

/// Format classification only. Supabase still authenticates the key and
/// checks which project issued it.
SupabaseClientKeyKind classifySupabaseClientKey(String input) {
  final key = input.trim();
  if (key.startsWith('sb_secret_')) return SupabaseClientKeyKind.privileged;
  if (key == input &&
      RegExp(r'^sb_publishable_[A-Za-z0-9_-]+$').hasMatch(key)) {
    return SupabaseClientKeyKind.publicKey;
  }
  final parts = key.split('.');
  final segment = RegExp(r'^[A-Za-z0-9_-]+$');
  if (parts.length != 3 ||
      parts[1].length > 8192 ||
      !parts.every(segment.hasMatch)) {
    return SupabaseClientKeyKind.unsupported;
  }
  try {
    final payload = jsonDecode(
      utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
    );
    if (payload is! Map<String, dynamic>)
      return SupabaseClientKeyKind.unsupported;
    if (payload['role'] == 'service_role' ||
        payload['role'] == 'supabase_admin') {
      return SupabaseClientKeyKind.privileged;
    }
    if (payload['role'] == 'anon' && key == input)
      return SupabaseClientKeyKind.publicKey;
  } on FormatException {
    return SupabaseClientKeyKind.unsupported;
  }
  return SupabaseClientKeyKind.unsupported;
}

bool isPrivilegedSupabaseKey(String input) =>
    classifySupabaseClientKey(input) == SupabaseClientKeyKind.privileged;
