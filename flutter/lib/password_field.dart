import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show AutofillHints;
import 'package:zxcvbnm/languages/en.dart' as english;
import 'package:zxcvbnm/zxcvbnm.dart';

final _estimateStrength = Zxcvbnm(dictionaries: english.dictionaries);
const _strengthLabels = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    required this.label,
    required this.controller,
    required this.isNewPassword,
    this.showStrength = false,
  });

  final String label;
  final TextEditingController controller;
  final bool isNewPassword;
  final bool showStrength;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_hideWhenCleared);
  }

  @override
  void didUpdateWidget(covariant PasswordField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_hideWhenCleared);
      _visible = false;
      widget.controller.addListener(_hideWhenCleared);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_hideWhenCleared);
    super.dispose();
  }

  void _hideWhenCleared() {
    if (_visible && widget.controller.text.isEmpty) {
      setState(() => _visible = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final input = TextField(
      controller: widget.controller,
      obscureText: !_visible,
      autocorrect: false,
      enableSuggestions: false,
      autofillHints: [
        widget.isNewPassword ? AutofillHints.newPassword : AutofillHints.password,
      ],
      decoration: InputDecoration(
        labelText: widget.label,
        border: const OutlineInputBorder(),
        suffixIcon: IconButton(
          tooltip: '${_visible ? 'Hide' : 'Show'} ${widget.label.toLowerCase()}',
          onPressed: () => setState(() => _visible = !_visible),
          icon: Icon(_visible ? Icons.visibility_off : Icons.visibility),
        ),
      ),
    );
    if (!widget.showStrength) return input;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      input,
      ValueListenableBuilder<TextEditingValue>(
        valueListenable: widget.controller,
        builder: (context, value, child) {
          final password = value.text;
          if (password.isEmpty || password.length > 128) return const SizedBox.shrink();
          final score = _estimateStrength(password).score;
          final label = _strengthLabels[score];
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              LinearProgressIndicator(value: score / 4,
                semanticsLabel: 'Estimated password strength: $label'),
              Text(label),
            ]),
          );
        },
      ),
    ]);
  }
}
