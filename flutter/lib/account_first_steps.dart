import 'package:flutter/material.dart';

/// Guidance only. It never starts an auth flow or changes account settings.
class AccountFirstSteps extends StatelessWidget {
  const AccountFirstSteps({
    super.key,
    required this.verifiedRole,
    required this.emailConfirmedAt,
  });

  final String? verifiedRole;
  final String? emailConfirmedAt;

  @override
  Widget build(BuildContext context) {
    final confirmation = emailConfirmedAt;
    if (verifiedRole != 'customer' ||
        confirmation == null ||
        DateTime.tryParse(confirmation) == null) {
      return const SizedBox.shrink();
    }
    return const ExpansionTile(
      title: Text('Getting started'),
      children: [
        ListTile(
          title: Text('Protect your account'),
          subtitle: Text('Use Account security to set up an authenticator.'),
        ),
        ListTile(
          title: Text('Review signed-in devices'),
          subtitle: Text('Use Session management to see and sign out devices.'),
        ),
      ],
    );
  }
}
