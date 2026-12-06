# Reference web keyboard focus (125)

The previous button and input outline had less than 3:1 contrast on
the white reference surface. The reference stylesheet now uses a
contrasting, offset focus ring for keyboard-focused links, buttons,
inputs, selects, textareas and disclosure summaries. The offset places
the ring on the light surface, separate from dark button fills. Browser
focus behavior, tab order, keyboard handling and all authentication
logic are unchanged. The reference stylesheet is not shipped as part
of the embedded web SDK.

Reviewed [GitHub Primer CSS](https://github.com/primer/css/blob/9b16625cfb23b527739dc315cde64a09a4cd8ecd/src/base/base.scss)
at commit `9b16625cfb23b527739dc315cde64a09a4cd8ecd` (source blob
`39b6e6b8f86f43b0d82c0722a8d803ad2ff556c3`; MIT license blob
`4a03ad6b7a8c5010c4d4636042ca523def14921b`). Its base stylesheet applies
a visible keyboard focus outline to more than form inputs. This change
uses that pattern with Identity's light palette and covers its native
controls; no upstream code or dependency was imported.
[Microsoft's earnings report](https://www.microsoft.com/en-us/investor/events/FY-2024/earnings-FY-2024-Q4)
identifies actual GitHub revenue. The [W3C non-text contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)
sets the 3:1 bar against the adjacent surface for an authored focus
indicator.

The new test builds the actual production stylesheet and verifies that
the shared keyboard outline meets 3:1 against the reference page,
panel and inset-box surfaces. It failed on the previous white-surface
contrast and passes on this change. This is a specific stylesheet
check, not full keyboard navigation, forced-colours, screen-reader,
Flutter, product-embedder or WCAG conformance evidence. No deployment.

## Mounted form transitions

Before this change the form-local “Forgot your password?” trigger left
the document on a new form with no heading, while the focused trigger
was removed. The reference auth component now focuses the replacement
heading for form-local changes among sign-in, recovery and signup. Its
persistent account navigation buttons instead retain focus when used.
A heading is not an extra Tab stop; from it, the next Tab reaches the
new email field. Recovery and resend get distinct headings without
changing requests, validation, callback paths or provider behavior.

Rechecked the exact Primer source linked above for keyboard-visible
native focus and the [W3C focus-order explanation](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html)
for logical focus through changed content. The heading and component
wiring are original Identity code atop the existing attributed forms;
no upstream code or dependency was added.

The mounted loopback Chromium command failed against the unmodified
app because recovery lacked its own heading. It then passed with the
new code: Tab moved through sign-in fields and controls, Enter opened
recovery, and the next Tab reached the recovery email field. Switching
back using persistent navigation retained its button's focus. The
form-local signup and sign-in return transitions focused their new
headings. Existing mounted signup, email sign-in, preferences, history,
and shared/private tab regressions also passed against the disposable
provider.

```sh
bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link
```

Screen-reader announcements, other input modes, native and installed
product behavior, and broad accessibility conformance remain unverified.

## Authenticator challenge after password sign-in

The focused password form was removed when the two-step prompt appeared,
leaving keyboard focus at the document body. The reference app now tracks
the locally completed password sign-in by account and provider session.
When that exact session opens the challenge and focus was lost, it moves
focus to the new heading. The heading is not an extra Tab stop. A peer tab
that only receives a session update does not move focus, and neither does
a page that already has focus on another control. Authorization and MFA
verification are unchanged.

Reviewed the same pinned Primer CSS keyboard pattern above and the W3C
focus-order guidance. This is original React wiring and imports no
reference code. The mounted Chromium test reproduced the lost focus
before the fix and checks Enter on the password form, heading focus, Tab
to the code for the one-authenticator case, an unfocused peer prompt,
and completion of actual disposable provider MFA. This is keyboard
evidence, not a screen-reader or installed-product sign-off.

## Accessible operation feedback

The reference web account screen and web email-link, email-code and passkey
sign-in forms keep a status region mounted before adding feedback. A
mounted Chromium fixture verifies the email-link receipt updates that same
region in place, without changing the existing message or authentication.
This follows the [W3C status-message technique](https://www.w3.org/WAI/WCAG21/Techniques/aria/ARIA22).

The reference Flutter screen keeps a stable
[polite live region](https://api.flutter.dev/flutter/semantics/SemanticsProperties/liveRegion.html)
for its existing feedback. The widget test checks that the same live-region
widget receives the new text. These checks do not establish spoken
announcements on a real screen reader, mobile-device or product acceptance.

### Profile and communication preference feedback

The reference profile and communication-preference panels reuse the
existing stable web and Flutter status components. The regions remain
mounted while saves, reloads, and errors change the text. The reference
profile section also has an accessible heading association. This does
not change write acknowledgment, consent, or session behavior.

The mounted Chromium fixture verifies that a profile rejection and a
confirmed preference save update the same region that was present
before the request. The Flutter profile widget regression checks the
same component stays mounted through a confirmed save. Physical
screen-reader, installed-product and signed-device checks remain open.
