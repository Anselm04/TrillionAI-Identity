import 'package:flutter/material.dart';

/// Do not place an account export on the system clipboard without the
/// person's explicit choice. Dismissing the dialog is not consent.
Future<bool> confirmPrivateExportCopy(BuildContext context) async =>
    await showDialog<bool>(
      context: context,
      builder:
          (dialog) => AlertDialog(
            title: const Text('Copy private Identity data?'),
            content: const Text(
              'This puts your Identity account data on the system clipboard. '
              'Other apps may read or sync it. Copy only if you can save it somewhere private.',
            ),
            actions: [
              TextButton(
                autofocus: true,
                onPressed: () => Navigator.of(dialog).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.of(dialog).pop(true),
                child: const Text('Copy private data'),
              ),
            ],
          ),
    ) ==
    true;
