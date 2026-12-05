import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/support_view_payload.dart';

void main() {
  test('support consent requires exact grant and revoke statuses', () {
    expect(confirmedSupportConsentResponse(200, 200, '{}'), isTrue);
    expect(confirmedSupportConsentResponse(200, 201, '{}'), isFalse);
    expect(confirmedSupportConsentResponse(201, 201, '{}'), isTrue);
    expect(confirmedSupportConsentResponse(201, 200, '{}'), isFalse);
    expect(confirmedSupportConsentResponse(204, 204, ''), isTrue);
    expect(confirmedSupportConsentResponse(204, 204, '{}'), isFalse);
    expect(confirmedSupportConsentResponse(204, 200, ''), isFalse);
  });
}
