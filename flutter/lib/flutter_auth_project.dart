/// Validate the reference app's provider before initializing Auth or
/// allocating an HTTP client. Signed mobile storage remains HTTPS-only.
String resolveFlutterAuthProject(
  String input, {
  required bool allowDebugLoopback,
}) {
  Never invalid() =>
      throw ArgumentError(
        'Identity requires an unambiguous HTTPS provider URL.',
      );
  if (!RegExp(r'^https?://[^/]', caseSensitive: false).hasMatch(input) ||
      RegExp(r'[\s?#\\]').hasMatch(input)) {
    invalid();
  }
  final project = Uri.tryParse(input);
  if (project == null ||
      !project.hasAuthority ||
      project.host.isEmpty ||
      project.authority.contains('@') ||
      project.userInfo.isNotEmpty ||
      project.hasQuery ||
      project.hasFragment ||
      project.port < 1 ||
      project.port > 65535) {
    invalid();
  }
  final local = {'localhost', '127.0.0.1', '::1'}.contains(project.host);
  if (project.scheme != 'https' &&
      !(allowDebugLoopback && local && project.scheme == 'http')) {
    invalid();
  }
  return project.toString().replaceFirst(RegExp(r'/+$'), '');
}
