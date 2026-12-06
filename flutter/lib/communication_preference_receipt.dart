bool? exactOptionalEmailPreference(Object? value) {
  if (value is! Map || value.length != 1 || !value.containsKey('optional_email_updates')) return null;
  final enabled = value['optional_email_updates'];
  return enabled is bool ? enabled : null;
}

bool? confirmedOptionalEmailPreference(int status, Object? value) =>
    status == 200 ? exactOptionalEmailPreference(value) : null;
