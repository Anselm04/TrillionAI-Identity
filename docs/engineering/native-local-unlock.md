# Local biometric unlock for a native account screen (ID-008)

The Flutter SDK exports the opt-in `IdentityNativeLocalUnlock` widget. An
Android or iOS product host places its already authorized, private account
subtree inside the widget and supplies its own stable OS biometric-only
prompt. It must return true only for a successful biometric result from that
specific prompt; passcodes, cancellation and unsupported hardware are not
success for this option. Keep registration, sign-in, recovery and the product's
sign-out/reset flow outside the gate. A host can hand that existing sign-out
action into the locked screen.

The gate never asks for a credential or visits a provider endpoint. It does
not change token storage or refresh, create a session, confer an MFA level,
replace passkeys or change owner recovery. The wrapped subtree is unmounted
while locked. Foreground completion must match the original non-anonymous
provider session. Losing focus after unlocking, backgrounding while a prompt
is pending, expiry, changing sessions, changing the host integration or
starting sign-out relocks the view. Duplicate requests through the widget
are serialized; the product must also serialize its OS prompt against
prompts from other screens, including during widget replacement.

A product still needs its own native prompt and must qualify all protected
routes and app-switcher/screenshot privacy on actual signed devices.
This is not encrypted storage, a system screen lock, a logout mechanism or
a boundary around other routes and background work. The reference app does
not silently enable an unconfigured prompt. The existing secure storage and
server authorization remain the underlying boundaries.

## Reference-first and proof boundary

At Identity baseline `00272394b7fba0d0f758b3f363cf8b8f26c01e19`, reviewed:
- [Locked GoTrue Dart 2.27.3](https://pub.dev/api/archives/gotrue-2.27.3.tar.gz)
  archive SHA-256 `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`
  (MIT). `lib/src/types/session.dart` SHA-256
  `5e35fe388e6d465d24f579cd4f484f7247f7af83341cec0c31b9597e60676bb9`
  distinguishes provider token expiry from device presence.
  [Commercial reference](https://supabase.com/customers/shotgun).
- Already locked
  [flutter_secure_storage 10.3.4](https://pub.dev/api/archives/flutter_secure_storage-10.3.4.tar.gz)
  archive SHA-256 `fe638107c5f69119156ada2db5a57734385fac3f64430bd7252a00d3ead2ca4b`
  (BSD-3-Clause). Android options SHA-256
  `269ec3bca33beb5e6a38090a801ae57558688d993016d4c1dce20914ebc8eb07`
  and Apple options SHA-256
  `6a2b6e1b9f7e601d56a102ab1e7de298f24606111047b2e67bdfca472c382576`
  show the differences between OS-backed storage and explicit device
  presence. Do not enable per-read prompts on the provider refresh store.

Existing Identity session continuity supplies the same user and provider
session key. No upstream implementation was copied and no dependency added.
The network-free Flutter widget tests use a synthetic session, lifecycle
events and an injected prompt, not native hardware or live accounts.
