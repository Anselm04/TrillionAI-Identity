import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show AutofillHints;

import 'password_field.dart';

/// Pairs the email identifier and its password without asking the OS to
/// save incomplete or abandoned input when the form goes away.
class IdentityCredentialFields extends StatelessWidget {
  const IdentityCredentialFields({
    super.key,
    required this.email,
    required this.password,
    required this.confirmation,
    required this.registration,
  });

  final TextEditingController email;
  final TextEditingController password;
  final TextEditingController confirmation;
  final bool registration;

  @override
  Widget build(BuildContext context) => AutofillGroup(
    onDisposeAction: AutofillContextAction.cancel,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: TextField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            autofillHints: const [AutofillHints.username],
            autocorrect: false,
            decoration: const InputDecoration(
              labelText: 'Email',
              border: OutlineInputBorder(),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: PasswordField(
            label: 'Password',
            controller: password,
            isNewPassword: registration,
            showStrength: registration,
          ),
        ),
        if (registration)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: PasswordField(
              label: 'Confirm password',
              controller: confirmation,
              isNewPassword: true,
            ),
          ),
      ],
    ),
  );
}
