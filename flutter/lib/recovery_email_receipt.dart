/// Public Auth mail cooldowns must not reveal whether an address is eligible.
bool neutralRecoveryEmailStatus(String? statusCode) =>
    statusCode == '404' || statusCode == '429';

const neutralRecoveryEmailReceipt =
    'If this address is eligible, check your email. If nothing arrives, try again later.';
const unavailableRecoveryEmailReceipt =
    'Email delivery is unavailable. Try again later.';
