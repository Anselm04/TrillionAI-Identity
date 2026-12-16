import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/public_identity_acknowledgement.dart';

void main() {
  test('email and waitlist acknowledgements are not interchangeable', () {
    const email = {
      'message': 'If this address is eligible, an email has been requested.',
    };
    const waitlist = {
      'message': 'If eligible, your waitlist request may be reviewed.',
    };
    expect(
      confirmedPublicIdentityAcknowledgement(
        '/auth/passwordless/register',
        202,
        email,
      ),
      isTrue,
    );
    expect(
      confirmedPublicIdentityAcknowledgement(
        '/auth/passwordless/email',
        202,
        email,
      ),
      isTrue,
    );
    expect(
      confirmedPublicIdentityAcknowledgement('/auth/waitlist', 202, waitlist),
      isTrue,
    );
    expect(
      confirmedPublicIdentityAcknowledgement(
        '/auth/passwordless/email',
        202,
        waitlist,
      ),
      isFalse,
    );
    expect(
      confirmedPublicIdentityAcknowledgement('/auth/waitlist', 202, email),
      isFalse,
    );
    expect(
      confirmedPublicIdentityAcknowledgement('/auth/waitlist', 200, waitlist),
      isFalse,
    );
    expect(
      confirmedPublicIdentityAcknowledgement('/auth/waitlist', 202, {
        ...waitlist,
        'private': true,
      }),
      isFalse,
    );
  });
}
