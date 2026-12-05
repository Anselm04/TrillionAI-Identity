import 'dart:async';

import 'package:flutter/foundation.dart'
    show defaultTargetPlatform, kIsWeb, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'session_continuity.dart';

typedef _AccountSession = ({String userId, String sessionId});

/// An opt-in screen lock for an already authenticated native account view.
///
/// The host supplies a stable, platform-backed, biometric-only prompt. It
/// must return true only for that prompt's successful OS response. This
/// widget does not sign in, assert server identity, verify MFA, or protect
/// other routes, stored credentials, or host background operations.
class IdentityNativeLocalUnlock extends StatefulWidget {
  const IdentityNativeLocalUnlock({
    super.key,
    required this.supabase,
    required this.requestBiometric,
    required this.child,
    this.onSignOut,
  });

  final SupabaseClient supabase;
  final Future<bool> Function() requestBiometric;
  final Widget child;
  final VoidCallback? onSignOut;

  @override
  State<IdentityNativeLocalUnlock> createState() => _IdentityNativeLocalUnlockState();
}

class _IdentityNativeLocalUnlockState extends State<IdentityNativeLocalUnlock>
    with WidgetsBindingObserver {
  StreamSubscription<AuthState>? _authChanges;
  Timer? _expiryTimer;
  late AppLifecycleState _lifecycle;
  _AccountSession? _observed;
  _AccountSession? _unlockedFor;
  var _generation = 0;
  var _running = false;
  var _tryAgain = false;

  _AccountSession? _readBinding() {
    if (kIsWeb || (defaultTargetPlatform != TargetPlatform.android &&
        defaultTargetPlatform != TargetPlatform.iOS)) return null;
    final session = widget.supabase.auth.currentSession;
    if (session == null || session.user.isAnonymous) return null;
    final expiresAt = session.expiresAt;
    if (expiresAt == null || expiresAt <= 0 || expiresAt >= 8640000000000 ||
        session.isExpired) return null;
    final sessionId = clientSessionId(session.accessToken);
    if (session.user.id.isEmpty || sessionId == null) return null;
    return (userId: session.user.id, sessionId: sessionId);
  }

  void _invalidate() {
    _expiryTimer?.cancel();
    _expiryTimer = null;
    _generation++;
    _unlockedFor = null;
    _tryAgain = false;
  }

  void _scheduleExpiry() {
    _expiryTimer?.cancel();
    final expiresAt = widget.supabase.auth.currentSession?.expiresAt;
    if (expiresAt == null) return;
    final remaining = DateTime.fromMillisecondsSinceEpoch(expiresAt * 1000)
        .difference(DateTime.now());
    _expiryTimer = Timer(remaining, () {
      if (!mounted || _unlockedFor == null) return;
      if (_readBinding() == _unlockedFor) {
        _scheduleExpiry();
      } else {
        setState(_invalidate);
      }
    });
  }

  void _observeAccount() {
    final auth = widget.supabase.auth;
    _observed = _readBinding();
    _authChanges = auth.onAuthStateChange.listen((change) {
      if (!mounted || widget.supabase.auth != auth) return;
      final current = _readBinding();
      if (current != _observed || change.event == AuthChangeEvent.signedOut ||
          change.event == AuthChangeEvent.passwordRecovery) {
        setState(() {
          _observed = current;
          _invalidate();
        });
      } else if (_unlockedFor != null) {
        _scheduleExpiry();
      }
    }, onError: (Object _, StackTrace __) {
      if (mounted && widget.supabase.auth == auth) setState(_invalidate);
    });
  }

  @override
  void initState() {
    super.initState();
    final binding = WidgetsBinding.instance;
    _lifecycle = binding.lifecycleState ?? AppLifecycleState.detached;
    binding.addObserver(this);
    _observeAccount();
  }

  @override
  void didUpdateWidget(covariant IdentityNativeLocalUnlock oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.supabase != widget.supabase) {
      unawaited(_authChanges?.cancel());
      _invalidate();
      _observeAccount();
    } else if (oldWidget.requestBiometric != widget.requestBiometric) {
      _invalidate();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    setState(() {
      _lifecycle = state;
      // The OS prompt itself can temporarily make a foreground app inactive.
      // That does not authorize a background completion or preserve an
      // existing unlock after the previously revealed screen loses focus.
      if (state != AppLifecycleState.resumed &&
          (state != AppLifecycleState.inactive || _unlockedFor != null)) {
        _invalidate();
      }
    });
  }

  Future<void> _unlock() async {
    final captured = _readBinding();
    if (captured == null || _running || _lifecycle != AppLifecycleState.resumed) {
      return;
    }
    final attempt = ++_generation;
    setState(() {
      _running = true;
      _tryAgain = false;
    });
    var approved = false;
    try {
      approved = await widget.requestBiometric();
    } catch (_) {
      // Unsupported hardware, cancellation, and platform errors stay locked.
    }
    if (!mounted) return;
    final current = _readBinding();
    final valid = _generation == attempt && current == captured &&
        _lifecycle == AppLifecycleState.resumed;
    setState(() {
      _running = false;
      if (!valid) return;
      _unlockedFor = approved ? captured : null;
      if (approved) _scheduleExpiry();
      _tryAgain = !approved;
    });
  }

  @override
  Widget build(BuildContext context) {
    final current = _readBinding();
    if (_lifecycle == AppLifecycleState.resumed &&
        current != null && current == _unlockedFor) {
      return widget.child;
    }
    final signOut = widget.onSignOut;
    return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
      const Text('Account screen locked'),
      if (_tryAgain)
        const Text('Could not unlock this screen. Try again.'),
      if (current != null)
        OutlinedButton(
          onPressed: _running || _lifecycle != AppLifecycleState.resumed
              ? null : _unlock,
          child: Text(_running ? 'Checking device…' : 'Unlock with biometrics'),
        ),
      if (signOut != null)
        TextButton(onPressed: () {
          setState(_invalidate);
          signOut();
        }, child: const Text('Sign out')),
    ]));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _expiryTimer?.cancel();
    unawaited(_authChanges?.cancel());
    super.dispose();
  }
}
