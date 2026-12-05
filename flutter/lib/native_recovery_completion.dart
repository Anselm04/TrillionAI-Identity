import 'validation.dart';

class RecoverySignOutUnconfirmed implements Exception {
  const RecoverySignOutUnconfirmed();

  @override
  String toString() =>
      'Password updated. Sign-out could not be confirmed. If this recovery session is still active, retry sign-out.';
}

/// A one-session operation. Confirmation of the password write is kept
/// in memory, but the operation does not retain the password.
/// The caller must bind every callback to the verified recovery session.
class NativeRecoveryCompletion {
  NativeRecoveryCompletion({
    required bool Function() isCurrent,
    required Future<void> Function(String) updatePassword,
    required Future<void> Function() signOut,
  }) : _isCurrent = isCurrent,
       _updatePassword = updatePassword,
       _signOut = signOut;

  final bool Function() _isCurrent;
  final Future<void> Function(String) _updatePassword;
  final Future<void> Function() _signOut;
  bool _updated = false;
  bool _working = false;
  bool _finished = false;

  bool get passwordUpdated => _updated;

  Future<void> complete({String? password, String? confirmation}) async {
    if (_finished) return;
    if (_working) throw StateError('Recovery is already in progress.');
    _working = true;
    try {
      if (!_isCurrent()) {
        if (_updated) throw const RecoverySignOutUnconfirmed();
        throw StateError('A current password recovery session is required.');
      }
      if (!_updated) {
        final validation = newPasswordValidation(
          password ?? '',
          confirmation ?? '',
        );
        if (validation != null) throw ArgumentError(validation);
        await _updatePassword(password!);
        _updated = true;
      }
      if (!_isCurrent()) throw const RecoverySignOutUnconfirmed();
      try {
        await _signOut();
      } catch (_) {
        throw const RecoverySignOutUnconfirmed();
      }
      _finished = true;
    } finally {
      _working = false;
    }
  }
}
