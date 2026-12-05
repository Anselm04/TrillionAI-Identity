import 'dart:async';
import 'package:flutter/material.dart';

import 'identity_operation_status.dart';
import 'communication_preference_receipt.dart';

typedef CommunicationPreferenceRequest = Future<Map<String, dynamic>> Function(
  String method, [Object? body]);

/// Mount one instance per signed-in provider session. The host binds
/// [request] to that session and supplies only the Identity API endpoint.
class CommunicationPreferences extends StatefulWidget {
  const CommunicationPreferences({
    super.key,
    required this.request,
    this.accountBusy = false,
  });

  final CommunicationPreferenceRequest request;
  final bool accountBusy;

  @override
  State<CommunicationPreferences> createState() => _CommunicationPreferencesState();
}

class _CommunicationPreferencesState extends State<CommunicationPreferences> {
  bool? _saved;
  bool _draft = false;
  bool _working = true;
  String _message = '';

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() { _working = true; _message = ''; });
    try {
      final value = exactOptionalEmailPreference(await widget.request('GET'));
      if (value == null) throw StateError('Invalid communication preference.');
      if (!mounted) return;
      setState(() { _saved = value; _draft = value; _working = false; });
    } catch (_) {
      if (mounted) setState(() {
        _saved = null;
        _working = false;
        _message = 'Could not load your communication preferences.';
      });
    }
  }

  Future<void> _save() async {
    if (_working || widget.accountBusy || _saved == null || _draft == _saved) return;
    final value = _draft;
    setState(() { _working = true; _message = ''; });
    try {
      final result = await widget.request('PATCH', {'optional_email_updates': value});
      if (exactOptionalEmailPreference(result) != value) throw StateError('Change unconfirmed.');
      if (!mounted) return;
      setState(() {
        _saved = value;
        _working = false;
        _message = 'Communication preference saved.';
      });
    } catch (_) {
      if (mounted) setState(() {
        _saved = null;
        _working = false;
        _message = 'The change could not be confirmed. Reload to see your saved preference.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Communication preferences'),
      const Text('Changes here do not affect password reset, verification, or account security emails.'),
      if (_saved != null) ...[
        CheckboxListTile(
          title: const Text('Optional account email updates'),
          value: _draft,
          onChanged: _working || widget.accountBusy ? null
            : (value) { if (value != null) setState(() => _draft = value); },
        ),
        FilledButton(
          onPressed: _working || widget.accountBusy || _draft == _saved ? null : _save,
          child: const Text('Save communication preference'),
        ),
      ],
      if (_saved == null && !_working)
        OutlinedButton(
          onPressed: widget.accountBusy ? null : _load,
          child: const Text('Reload communication preferences'),
        ),
      IdentityOperationStatus(
        message: _working ? (_saved == null ? 'Loading preferences…' : 'Saving preference…') : _message,
      ),
    ],
  );
}
