import 'package:flutter/material.dart';
import 'identity_api.dart';
import 'session_continuity.dart';

class RecoveryApproval extends StatefulWidget {
  const RecoveryApproval({super.key, required this.api});

  final IdentityApi api;

  @override
  State<RecoveryApproval> createState() => _RecoveryApprovalState();
}

class _RecoveryApprovalState extends State<RecoveryApproval> {
  final _case = TextEditingController();
  bool _busy = false;
  String _status = '';
  static final _uuid = RegExp(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    caseSensitive: false,
  );

  Future<void> _run({bool preview = false, bool reset = false}) async {
    if (_busy) return;
    final id = _case.text.trim();
    final initialSession = widget.api.client.auth.currentSession;
    bool current() {
      final latest = widget.api.client.auth.currentSession;
      return mounted && sameIdentitySession(
        initialSession?.accessToken, initialSession?.user.id,
        latest?.accessToken, latest?.user.id,
      );
    }
    if (!current()) return;
    if (!_uuid.hasMatch(id)) {
      setState(() => _status = 'Enter the recovery case ID.');
      return;
    }
    setState(() {
      _busy = true;
      _status = '';
    });
    try {
      if (reset) {
        final confirm = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Reset approved TOTP?'),
            content: const Text('This removes all TOTP authenticators and revokes all current sessions for this account.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
              TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Reset')),
            ],
          ),
        );
        if (confirm != true || !current()) return;
        final result = await widget.api.request(
          'POST', '/owner/mfa-recovery/requests/$id/reset', {'confirm': 'RESET_TOTP'},
        );
        if (!current()) return;
        if (result['resetRecorded'] != true || result['sessionsRevokedAtReset'] != true) {
          throw StateError('Unexpected reset response.');
        }
        setState(() => _status = 'TOTP reset recorded and existing sessions revoked.');
        return;
      }
      if (preview) {
        final inventory = await widget.api.request(
          'GET', '/owner/mfa-recovery/requests/$id/reset-preview',
        );
        if (!current()) return;
        final totp = inventory['totpCount'];
        final other = inventory['otherFactorCount'];
        if (totp is! int || other is! int ||
            inventory['mfaChanged'] != false || inventory['unlockAuthorized'] != false) {
          throw StateError('Unexpected factor inventory response.');
        }
        setState(() => _status = 'Current inventory: $totp TOTP factor(s), $other other factor(s).');
        return;
      }
      final assessment = await widget.api.request(
        'GET', '/admin/mfa-recovery/requests/$id/assessment',
      );
      if (!current()) return;
      if (assessment['status'] != 'independent_review_recorded' ||
          assessment['unlockAuthorized'] != false ||
          assessment['mfaResetAuthorized'] != false) {
        setState(() => _status = 'The case does not meet the review requirements.');
        return;
      }
      final confirm = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Record recovery approval?'),
          content: const Text('This records a decision without changing account access or factors.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Approve')),
          ],
        ),
      );
      if (confirm != true || !current()) return;
      final result = await widget.api.request(
        'POST', '/owner/mfa-recovery/requests/$id/approve', {'confirm': 'APPROVE'},
      );
      if (!current()) return;
      if (result['decision'] != 'approved' || result['mfaChanged'] != false ||
          result['unlockAuthorized'] != false) {
        throw StateError('Unexpected recovery response.');
      }
      setState(() => _status = 'Approval recorded. Account access and MFA are unchanged.');
    } catch (_) {
      if (current()) {
        setState(() => _status = reset
            ? 'Reset could not be confirmed. Check approval or retry from this session.'
            : preview
            ? 'Unable to load the factor inventory. An active approval from this session is required.'
            : 'Unable to record a recovery approval.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _case.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(children: [
    TextField(
      controller: _case,
      enabled: !_busy,
      decoration: const InputDecoration(labelText: 'Recovery case ID'),
    ),
    OutlinedButton(
      onPressed: _busy ? null : () => _run(),
      child: const Text('Review and record recovery approval'),
    ),
    OutlinedButton(
      onPressed: _busy ? null : () => _run(preview: true),
      child: const Text('Preview factor inventory'),
    ),
    OutlinedButton(
      onPressed: _busy ? null : () => _run(reset: true),
      child: const Text('Reset approved TOTP'),
    ),
    if (_status.isNotEmpty) Text(_status),
  ]);
}
