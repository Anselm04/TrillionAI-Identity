import 'dart:async';
import 'package:flutter/material.dart';
import 'identity_api.dart' show IdentityRequestException;

typedef ProfileRequest = Future<Map<String, dynamic>> Function(
  String method, [Object? body]);

/// Keep one editor per provider session. The caller binds the request to
/// that session; disposal prevents a late response changing a new editor.
class ProfileEditor extends StatefulWidget {
  const ProfileEditor({super.key, required this.request, this.accountBusy = false});
  final ProfileRequest request;
  final bool accountBusy;

  @override
  State<ProfileEditor> createState() => _ProfileEditorState();
}

class _ProfileEditorState extends State<ProfileEditor> {
  static const _nameLimit = 80;
  final _name = TextEditingController();
  String? _saved;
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
      final response = await widget.request('GET');
      final name = response['display_name'];
      if (name is! String || name.length > _nameLimit) {
        throw StateError('Invalid profile response.');
      }
      if (!mounted) return;
      setState(() { _saved = name; _name.text = name; _working = false; });
    } catch (_) {
      if (mounted) setState(() { _message = 'Could not load your profile.'; _working = false; });
    }
  }

  String? get _pending {
    final name = _name.text.trim();
    return _saved == null || name == _saved || name.length > _nameLimit ? null : name;
  }

  Future<void> _save() async {
    final name = _pending;
    if (name == null || _working || widget.accountBusy) return;
    setState(() { _working = true; _message = ''; });
    try {
      final response = await widget.request('PATCH', {'display_name': name});
      if (!mounted) return;
      if (response['display_name'] != name) {
        _saveUnconfirmed();
        return;
      }
      setState(() {
        _saved = name; _name.text = name; _message = 'Profile saved.'; _working = false;
      });
    } catch (error) {
      if (!mounted) return;
      if (error is IdentityRequestException && error.status >= 400 && error.status < 500) {
        setState(() {
          _message = 'Could not save your profile. Please retry.'; _working = false;
        });
      } else {
        _saveUnconfirmed();
      }
    }
  }

  void _saveUnconfirmed() {
    setState(() {
      _saved = null;
      _message = 'The change could not be confirmed. Reload to see your saved profile.';
      _working = false;
    });
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      TextField(
        controller: _name,
        enabled: _saved != null && !_working && !widget.accountBusy,
        onChanged: (_) => setState(() {}),
        maxLength: _nameLimit,
        decoration: const InputDecoration(labelText: 'Display name'),
      ),
      FilledButton(
        onPressed: _working || widget.accountBusy || _pending == null ? null : _save,
        child: const Text('Save profile'),
      ),
      if (_saved == null && !_working)
        OutlinedButton(
          onPressed: widget.accountBusy ? null : _load,
          child: const Text('Retry profile load'),
        ),
      if (_working || _message.isNotEmpty)
        Semantics(
          liveRegion: true,
          child: Text(_working ? (_saved == null ? 'Loading profile…' : 'Saving profile…') : _message),
        ),
    ],
  );

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }
}
