import 'package:flutter/material.dart';

/// A stable polite live region for existing account feedback.
class IdentityOperationStatus extends StatelessWidget {
  const IdentityOperationStatus({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    liveRegion: true,
    child: message.isEmpty
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(message),
          ),
  );
}
