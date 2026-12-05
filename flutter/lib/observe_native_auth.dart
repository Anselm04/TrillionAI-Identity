import 'dart:async';

/// Surface a temporary failure without forwarding provider diagnostics or
/// turning an unverified stream error into a sign-in or a sign-out.
StreamSubscription<T> observeNativeAuth<T>(
  Stream<T> changes, {
  required void Function(T) onData,
  required void Function() onUnavailable,
}) => changes.listen(
  onData,
  onError: (Object _, StackTrace _) => onUnavailable(),
  cancelOnError: false,
);
