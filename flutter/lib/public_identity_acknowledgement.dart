/// An acknowledgement never proves delivery, registration or consent.
bool confirmedPublicIdentityAcknowledgement(
  String path,
  int status,
  Map<String, dynamic> data,
) {
  final expected = switch (path) {
    '/auth/passwordless/email' || '/auth/passwordless/register' =>
      'If this address is eligible, an email has been requested.',
    '/auth/waitlist' => 'If eligible, your waitlist request may be reviewed.',
    _ => null,
  };
  return expected != null &&
      status == 202 &&
      data.length == 1 &&
      data['message'] == expected;
}
