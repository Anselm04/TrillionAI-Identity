import 'dart:convert';
import 'dart:io';

import '../lib/public_auth_key.dart';

void main(List<String> args) {
  if (args.length != 1) {
    stderr.writeln('Pass the path to a Flutter JSON configuration file.');
    exitCode = 2;
    return;
  }
  try {
    final configFile = File(args.single);
    if (configFile.lengthSync() > 65536) {
      throw const FormatException('Configuration is too large');
    }
    final config = jsonDecode(configFile.readAsStringSync());
    if (config is! Map<String, dynamic>) {
      throw const FormatException('Expected a JSON object');
    }
    final key = config['SUPABASE_PUBLISHABLE_KEY'];
    if (key is! String || key.trim().isEmpty) {
      throw const FormatException('Missing public key');
    }
    if (isPrivilegedSupabaseKey(key)) {
      stderr.writeln(
        'SUPABASE_PUBLISHABLE_KEY must not contain a privileged Supabase key.',
      );
      exitCode = 1;
      return;
    }
    stdout.writeln('No recognized privileged key in SUPABASE_PUBLISHABLE_KEY.');
  } catch (_) {
    stderr.writeln(
      'Could not read a JSON configuration with a Supabase publishable key.',
    );
    exitCode = 2;
  }
}
