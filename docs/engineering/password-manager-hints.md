# Reference password-manager hints (ID 54)

The email address is still the account identifier and is still validated
as an email. The web sign-in and signup forms identify that field to
password managers as the account username and distinguish current and
new password fields. This does not add username-based sign-in.

The reference Flutter launcher groups the credential fields by sign-in
or signup, gives the email field an email keyboard and an identifier hint,
and uses the password hints appropriate to that action. It cancels the
platform autofill context when a group is removed instead of asking to
save abandoned input. Entry credentials are cleared when changing auth
forms or account sessions and are not reused by a password change or
recovery form. The app does not request a password-manager save.

The mounted Chromium check verifies the actual identifier and password
hints before exercising the existing signup and sign-in journeys. The
Flutter widget test checks grouping, cancellation configuration, input
hints, and default masking of new passwords. Neither check proves
interaction with an installed password manager or a signed device.

Reference: [web form autofill guidance](https://web.dev/articles/sign-in-form-best-practices)
and [Flutter autofill context lifecycle](https://api.flutter.dev/flutter/widgets/AutofillGroup/onDisposeAction.html).

The Flutter password field resets its reveal state when its controller is
cleared or replaced. An explicit reveal still applies to the current value;
it is not inherited by a subsequent entry. The widget removes the listener
when the controller changes or the field is disposed.
