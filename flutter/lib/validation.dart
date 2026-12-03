import 'dart:convert';

String? newPasswordValidation(String password, String confirmation) {
  if (password.length < 12) return 'Use at least 12 characters.';
  // Match the provider byte limit without trimming or truncating the input.
  if (utf8.encode(password).length > 72) {
    return 'Use at most 72 UTF-8 bytes. Some characters count as more than one byte.';
  }
  if (password != confirmation) return 'Passwords do not match.';
  return null;
}

String? registrationValidation(String email, String password, String confirmation) {
  final address = email.trim();
  if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(address)) {
    return 'Enter a valid email.';
  }
  return newPasswordValidation(password, confirmation);
}
