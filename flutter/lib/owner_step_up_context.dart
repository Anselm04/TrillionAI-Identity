/// The read-only owner ping confirms only a final, exact acknowledgement.
bool ownerStepUpReceiptConfirmed(int status, Map<String, dynamic> data) =>
    status == 200 && data.length == 1 && data['ok'] == true;

/// Keeps the reference UI's verification and server confirmation in one
/// current login context. The provider and API still make authorization
/// decisions independently.
Future<bool> confirmOwnerStepUp({
  required bool Function() isCurrent,
  required Future<void> Function() verifyFactor,
  required void Function() clearCode,
  required Future<bool> Function() confirmWithServer,
}) async {
  if (!isCurrent()) return false;
  await verifyFactor();
  if (!isCurrent()) return false;
  clearCode();
  if (!isCurrent()) return false;
  final confirmed = await confirmWithServer();
  if (!isCurrent()) return false;
  if (!confirmed) throw StateError('Privileged access not confirmed.');
  return true;
}
