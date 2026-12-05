import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'invitation_receipt.dart';

class OrganisationInvitations extends StatefulWidget {
  const OrganisationInvitations({
    super.key,
    required this.request,
    required this.isCurrentSession,
  });
  final Future<Map<String, dynamic>> Function(String, String, Object?) request;
  final bool Function() isCurrentSession;
  @override
  State<OrganisationInvitations> createState() =>
      _OrganisationInvitationsState();
}

class _OrganisationInvitationsState extends State<OrganisationInvitations> {
  final organisation = TextEditingController();
  final email = TextEditingController();
  final code = TextEditingController();
  String role = 'staff', message = '';
  String? issuedCode, issuedId, issuedOrg, expires;
  bool busy = false;
  bool get current => mounted && widget.isCurrentSession();
  Future<void> run(Future<void> Function() work) async {
    if (busy || !current) return;
    setState(() {
      busy = true;
      message = '';
    });
    try {
      await work();
    } catch (e) {
      if (current) setState(() => message = e.toString());
    } finally {
      if (current) setState(() => busy = false);
    }
  }

  Future<void> issue() => run(() async {
    final org = organisation.text.trim();
    setState(() {
      issuedCode = null;
      issuedId = null;
      issuedOrg = null;
      expires = null;
    });
    final result = await widget.request(
      'POST',
      '/v1/organisations/' + Uri.encodeComponent(org) + '/invitations',
      {'email': email.text.trim(), 'role': role},
    );
    if (!current) return;
    final receipt = issuedInvitation(result);
    if (receipt == null)
      throw StateError(
        'Invitation creation status is unknown. Check existing invitations before trying again.',
      );
    setState(() {
      issuedCode = receipt.token;
      issuedId = receipt.id;
      issuedOrg = org;
      expires = receipt.expiresAt;
      message =
          'Share the invitation code privately with the intended recipient.';
    });
  });
  Future<void> accept() => run(() async {
    final result = await widget.request('POST', '/v1/invitations/accept', {
      'token': code.text.trim(),
    });
    if (!current) return;
    if (!acceptedInvitation(result)) {
      throw StateError(
        'Invitation acceptance status is unknown. Check your organisations before trying again.',
      );
    }
    code.clear();
    setState(() => message = 'Invitation accepted.');
  });
  Future<void> revoke() => run(() async {
    if (issuedId == null || issuedOrg == null) return;
    await widget.request(
      'DELETE',
      '/v1/organisations/' +
          Uri.encodeComponent(issuedOrg!) +
          '/invitations/' +
          Uri.encodeComponent(issuedId!),
      null,
    );
    if (!current) return;
    setState(() {
      issuedCode = null;
      issuedId = null;
      message = 'Invitation revoked.';
    });
  });
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Organisation invitations'),
      TextField(
        controller: organisation,
        decoration: const InputDecoration(labelText: 'Organisation ID'),
      ),
      TextField(
        controller: email,
        keyboardType: TextInputType.emailAddress,
        decoration: const InputDecoration(labelText: 'Recipient email'),
      ),
      DropdownButton<String>(
        value: role,
        items: const [
          DropdownMenuItem(value: 'staff', child: Text('Staff')),
          DropdownMenuItem(value: 'customer', child: Text('Customer')),
          DropdownMenuItem(value: 'admin', child: Text('Admin')),
        ],
        onChanged:
            busy
                ? null
                : (v) {
                  if (v != null) setState(() => role = v);
                },
      ),
      FilledButton(
        onPressed: busy ? null : issue,
        child: const Text('Create invitation'),
      ),
      if (issuedCode != null) ...[
        SelectableText(issuedCode!),
        Text('Expires: ${expires ?? ""}'),
        TextButton(
          onPressed:
              busy
                  ? null
                  : () {
                    final value = issuedCode;
                    if (current && value != null)
                      Clipboard.setData(ClipboardData(text: value));
                  },
          child: const Text('Copy private code'),
        ),
        TextButton(
          onPressed: busy ? null : revoke,
          child: const Text('Revoke invitation'),
        ),
        TextButton(
          onPressed:
              busy
                  ? null
                  : () => setState(() {
                    issuedCode = null;
                    issuedId = null;
                  }),
          child: const Text('Hide code'),
        ),
      ],
      TextField(
        controller: code,
        autocorrect: false,
        enableSuggestions: false,
        decoration: const InputDecoration(labelText: 'Invitation code'),
      ),
      FilledButton(
        onPressed: busy ? null : accept,
        child: const Text('Accept invitation'),
      ),
      if (message.isNotEmpty) Text(message),
    ],
  );
  @override
  void dispose() {
    organisation.dispose();
    email.dispose();
    code.dispose();
    super.dispose();
  }
}
