import 'dart:async';

import 'package:flutter/material.dart';

import 'account_operation_generation.dart';
import 'identity_api.dart';
import 'identity_operation_status.dart';
import 'support_view_payload.dart';

class CustomerSupportConsent extends StatefulWidget {
  const CustomerSupportConsent({
    super.key,
    required this.open,
    required this.revoke,
  });
  final Future<Map<String, dynamic>> Function() open;
  final Future<void> Function() revoke;

  @override
  State<CustomerSupportConsent> createState() => _CustomerSupportConsentState();
}

class _CustomerSupportConsentState extends State<CustomerSupportConsent> {
  bool consent = false;
  bool busy = false;
  SupportGrant? grant;
  Timer? expiry;
  String message = '';

  Future<void> grantAccess() async {
    if (!consent || busy) return;
    setState(() {
      busy = true;
      message = '';
    });
    SupportGrant? verified;
    try {
      verified = supportGrant(await widget.open(), DateTime.now());
    } catch (_) {
      /* Only fixed status text is shown. */
    }
    if (!mounted) return;
    expiry?.cancel();
    setState(() {
      busy = false;
      consent = false;
      grant = verified;
      message =
          verified == null
              ? 'Could not confirm support consent.'
              : 'Read-only support is available until the time shown.';
    });
    if (verified != null) {
      expiry = Timer(verified.expiry.difference(DateTime.now()), () {
        if (!mounted) return;
        setState(() {
          grant = null;
          message = 'Support reference expired.';
        });
      });
    }
  }

  Future<void> revokeAccess() async {
    if (busy) return;
    setState(() {
      busy = true;
      message = '';
    });
    var confirmed = false;
    try {
      await widget.revoke();
      confirmed = true;
    } catch (_) {
      /* no claim */
    }
    if (!mounted) return;
    if (confirmed) expiry?.cancel();
    setState(() {
      busy = false;
      if (confirmed) {
        grant = null;
        consent = false;
      }
      message =
          confirmed
              ? 'Read-only support revoked.'
              : 'Could not confirm revocation. Try again, or sign out to end this session.';
    });
  }

  @override
  void dispose() {
    expiry?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Read-only account support'),
      const Text(
        'Support can check verified email and authenticator status, but cannot sign in as you.',
      ),
      CheckboxListTile(
        value: consent,
        onChanged:
            busy ? null : (value) => setState(() => consent = value == true),
        title: const Text(
          'I allow this read-only check for up to ten minutes.',
        ),
      ),
      OutlinedButton(
        onPressed: consent && !busy ? grantAccess : null,
        child: const Text('Allow read-only support'),
      ),
      TextButton(
        onPressed: busy ? null : revokeAccess,
        child: const Text('Revoke read-only support'),
      ),
      if (grant case final SupportGrant verified) ...[
        const Text('Private support reference'),
        SelectableText(verified.id),
        Text(
          'Share only with the support owner you are working with. Expires ${verified.expiry.toLocal()}.',
        ),
      ],
      IdentityOperationStatus(message: message),
    ],
  );
}

class OwnerSupportView extends StatefulWidget {
  const OwnerSupportView({super.key, required this.load});
  final Future<Map<String, dynamic>> Function(String) load;

  @override
  State<OwnerSupportView> createState() => _OwnerSupportViewState();
}

class _OwnerSupportViewState extends State<OwnerSupportView> {
  final input = TextEditingController();
  final gate = AccountOperationGeneration();
  bool? configured;
  bool busy = false;
  String message = '';

  Future<void> review() async {
    final id = supportReference(input.text);
    if (id == null) {
      setState(() {
        configured = null;
        message = 'Enter the customer’s support reference.';
      });
      return;
    }
    final ticket = gate.begin();
    if (ticket == null) return;
    input.clear();
    setState(() {
      configured = null;
      busy = true;
      message = '';
    });
    bool? result;
    var failure = 'Could not confirm a current support view.';
    try {
      result = supportAuthenticatorStatus(await widget.load(id));
    } on IdentityRequestException catch (error) {
      if (error.status == 401) failure = 'Verify private owner access again.';
    } catch (_) {
      /* No provider details are displayed. */
    }
    if (!mounted || !gate.finish(ticket)) return;
    setState(() {
      configured = result;
      busy = false;
      message = result == null ? failure : 'Read-only status loaded.';
    });
  }

  void clear() {
    gate.invalidate();
    input.clear();
    setState(() {
      configured = null;
      busy = false;
      message = '';
    });
  }

  @override
  void dispose() {
    gate.invalidate();
    input.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Read-only support review'),
      TextField(
        controller: input,
        enabled: !busy,
        maxLength: 36,
        onChanged: (_) => setState(() => configured = null),
        decoration: const InputDecoration(
          labelText: 'Customer support reference',
        ),
      ),
      OutlinedButton(
        onPressed: busy ? null : review,
        child: const Text('Check read-only support view'),
      ),
      TextButton(onPressed: clear, child: const Text('Clear support result')),
      if (configured case final bool configured) ...[
        const Text('Email verified'),
        Text(
          configured
              ? 'Verified authenticator configured'
              : 'No verified authenticator configured',
        ),
      ],
      IdentityOperationStatus(message: message),
    ],
  );
}
