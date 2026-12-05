import 'package:flutter/material.dart';
import 'identity_api.dart' show IdentityRequestException;

const signupWaitlistAcknowledgement = 'If eligible, your waitlist request may be reviewed.';
const nativeSignupWaitlistEnabled = bool.fromEnvironment('IDENTITY_SIGNUP_WAITLIST');

Map<String, Object>? signupWaitlistRequest(String input, bool contactConsent) {
  final address = input.trim().toLowerCase();
  if (!contactConsent ||
      address.length > 254 ||
      !RegExp(r'^[!-~]+$').hasMatch(address) ||
      !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(address)) {
    return null;
  }
  return {'email': address, 'request_invite_contact': true};
}

class SignupWaitlist extends StatefulWidget {
  const SignupWaitlist({super.key, required this.submit});
  final Future<Map<String, dynamic>> Function(Map<String, Object>) submit;

  @override
  State<SignupWaitlist> createState() => _SignupWaitlistState();
}

class _SignupWaitlistState extends State<SignupWaitlist> {
  final address = TextEditingController();
  bool consent = false;
  bool busy = false;
  String status = '';

  Future<void> send() async {
    if (busy) return;
    final request = signupWaitlistRequest(address.text, consent);
    if (request == null) {
      setState(() => status = 'Enter a valid email and agree to be contacted.');
      return;
    }
    setState(() {
      busy = true;
      status = 'Submitting waitlist request.';
    });
    var confirmed = false;
    var message = 'Waitlist requests are unavailable. Try again later.';
    try {
      final response = await widget.submit(request);
      final notice = response['message'];
      if (response.length == 1 && notice == signupWaitlistAcknowledgement) {
        confirmed = true;
        message = signupWaitlistAcknowledgement;
      }
    } on IdentityRequestException catch (error) {
      if (error.status == 429) {
        message = 'Too many requests. Try again later.';
      } else if (error.status == 0) {
        message = 'We couldn’t confirm your request. It wasn’t retried.';
      }
    } catch (_) {
      // Do not expose upstream data or claim an unconfirmed write succeeded.
    }
    if (!mounted) return;
    if (confirmed) address.clear();
    setState(() {
      if (confirmed) consent = false;
      status = message;
      busy = false;
    });
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Request a signup invitation'),
      const Text('You can request a review. This does not create an account.'),
      TextField(
        controller: address,
        enabled: !busy,
        maxLength: 254,
        keyboardType: TextInputType.emailAddress,
        autocorrect: false,
        decoration: const InputDecoration(labelText: 'Email for waitlist contact'),
      ),
      CheckboxListTile(
        value: consent,
        title: const Text('I agree to be contacted about this signup request.'),
        onChanged: busy ? null : (value) => setState(() => consent = value == true),
      ),
      OutlinedButton(
        onPressed: busy ? null : send,
        child: const Text('Request invitation'),
      ),
      if (status.isNotEmpty) Semantics(liveRegion: true, child: Text(status)),
    ],
  );

  @override
  void dispose() {
    address.dispose();
    super.dispose();
  }
}
