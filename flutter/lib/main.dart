import 'developer_applications.dart';
import 'domain_join.dart';
import 'customer_support_view.dart';
import 'confirmed_session_sign_out.dart';
import 'team_administration.dart';
import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart' show kDebugMode, kIsWeb, defaultTargetPlatform, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:qr_flutter/qr_flutter.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'identity_api.dart';
import 'identity_credential_fields.dart';
import 'identity_operation_status.dart';
import 'connected_accounts.dart';
import 'account_operation_generation.dart';
import 'session_inventory_receipt.dart';
import 'account_export_receipt.dart';
import 'account_mutation_receipt.dart';
import 'account_presentation_boundary.dart';
import 'account_first_steps.dart';
import 'mfa_check_generation.dart';
import 'organisation_invitations.dart';
import 'trillionai_identity.dart';
import 'mfa_factor_selection.dart';
import 'session_continuity.dart';
import 'recorded_password_sign_ins.dart';
import 'owner_step_up_context.dart';
import 'email_sign_in_code.dart';
import 'profile_editor.dart';
import 'public_auth_key.dart';
import 'communication_preferences.dart';
import 'password_field.dart';
import 'password_grant_http_client.dart';
import 'validation.dart';
import 'recovery_approval.dart';
import 'recovery_email_receipt.dart';
import 'observe_native_auth.dart';
import 'private_export_copy.dart';
import 'auth_callbacks.dart' show referenceAuthCallbacks;
import 'flutter_auth_project.dart';

const nativeSupportView = bool.fromEnvironment('IDENTITY_CUSTOMER_SUPPORT_VIEW');
const nativeDomainJoinIntake = bool.fromEnvironment('IDENTITY_DOMAIN_JOIN_INTAKE');
const nativeDomainJoinReview = bool.fromEnvironment('IDENTITY_DOMAIN_JOIN_REVIEW');

const rememberNativeSession = bool.fromEnvironment('IDENTITY_NATIVE_REMEMBER_SESSION', defaultValue: true);

const redirectUrl = String.fromEnvironment('AUTH_REDIRECT_URL');
const verificationLink = String.fromEnvironment('AUTH_VERIFICATION_URL');
const recoveryLink = String.fromEnvironment('AUTH_RECOVERY_URL');

AuthCallbacks? configuredCallbacks() => referenceAuthCallbacks(
  verificationUrl: verificationLink,
  recoveryUrl: recoveryLink,
  debugBuild: kDebugMode,
);

const _startupUnavailable =
    'Identity sign-in is unavailable. Contact the product administrator.';

void _showStartupMessage(String safeMessage) {
  runApp(MaterialApp(home: Scaffold(body: Center(
    child: Padding(padding: const EdgeInsets.all(20), child: Text(safeMessage)),
  ))));
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  const url = String.fromEnvironment('SUPABASE_URL');
  const key = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY');
  final keyKind = classifySupabaseClientKey(key);
  if (url.isEmpty || key.isEmpty || keyKind == SupabaseClientKeyKind.privileged ||
      (!kDebugMode && keyKind != SupabaseClientKeyKind.publicKey)) {
    _showStartupMessage(_startupUnavailable);
    return;
  }
  AuthCallbacks? callbacks;
  try {
    callbacks = configuredCallbacks();
    final protectedMobileStorage = !kIsWeb &&
        (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);
    final providerUrl = resolveFlutterAuthProject(url,
      allowDebugLoopback: kDebugMode && !protectedMobileStorage);
    final authOptions = await identityFlutterAuthOptions(providerUrl, rememberSession: rememberNativeSession);
    final providerHttp = PasswordGrantHttpClient(providerUrl, http.Client());
    try {
      await Supabase.initialize(
        url: providerUrl, publishableKey: key, authOptions: authOptions, httpClient: providerHttp,
      );
    } catch (_) {
      providerHttp.close();
      rethrow;
    }
  } on IdentityCredentialStorageUnavailable {
    _showStartupMessage('Secure sign-in storage is unavailable. Unlock your device and reopen Identity.');
    return;
  } catch (_) {
    // Configuration and provider exceptions may carry deployment details.
    // Never mount sign-in or reveal those diagnostics after failed startup.
    _showStartupMessage(_startupUnavailable);
    return;
  }
  runApp(MaterialApp(home: IdentityScreen(callbacks: callbacks)));
}

class IdentityScreen extends StatefulWidget {
  const IdentityScreen({super.key, this.callbacks, this.requestCaptcha});
  final AuthCallbacks? callbacks;
  final RequestIdentityCaptcha? requestCaptcha;
  @override
  State<IdentityScreen> createState() => _IdentityScreenState();
}

class _IdentityScreenState extends State<IdentityScreen> {
  final email = TextEditingController();
  final entryPassword = TextEditingController();
  final entryConfirmation = TextEditingController();
  final password = TextEditingController();
  final currentPassword = TextEditingController();
  final confirm = TextEditingController();
  final code = TextEditingController();
  final newEmail = TextEditingController();
  final deletePassword = TextEditingController();
  final deleteConfirmation = TextEditingController();
  late StreamSubscription<AuthState> changes;
  SupabaseClient get supabase => Supabase.instance.client;
  AuthState? recoveryEvent;
  NativeRecoveryCompletion? recoveryCompletion;
  late final IdentityAuth auth = IdentityAuth(
    supabase: supabase,
    requestCaptcha: widget.requestCaptcha,
    verificationUrl: widget.callbacks?.verificationUrl ?? (kDebugMode && redirectUrl.isNotEmpty ? redirectUrl : null),
    recoveryUrl: widget.callbacks?.recoveryUrl ?? (kDebugMode && redirectUrl.isNotEmpty ? redirectUrl : null),
  );
  IdentityApi get api => IdentityApi(supabase);
  bool busy = false;
  final accountOperations = AccountOperationGeneration();
  Session? observedLogin;
  int loginGeneration = 0;
  int localSignOutGeneration = 0;
  final mfaChecks = MfaCheckGeneration();
  int? operationTicket;
  bool needsMfa = false;
  String page = 'signin';
  String message = '';
  String? factorId;
  List<String> verifiedFactorIds = [];
  String? accountRole;
  String? enrollId;
  String? qr;
  String? secret;
  List<dynamic>? subscriptions;
  List<Map<String,dynamic>>? accountSessions;
  final passwordlessCode=TextEditingController();
  String? passwordlessEmail;
  final registrationCodeController=TextEditingController();
  bool registrationCode=false;
  String? registrationEmailSent;

  @override
  void initState() {
    super.initState();
    observedLogin = supabase.auth.currentSession;
    final presentation = AccountPresentationBoundary(observedLogin?.user.id);
    changes = observeNativeAuth(supabase.auth.onAuthStateChange, onData: (state) {
      if (!mounted) return;
      // Read the active SDK session rather than relying on a delayed event's
      // payload to identify which account may be shown.
      final active = supabase.auth.currentSession;
      final changedAccount = presentation.observe(active?.user.id);
      final replacedLogin = presentedIdentityLoginReplaced(observedLogin?.accessToken,
        observedLogin?.user.id, active?.accessToken, active?.user.id);
      final signedIn = state.event == AuthChangeEvent.signedIn;
      final signedOut = state.event == AuthChangeEvent.signedOut && active == null;
      if (active != null && !sameIdentitySession(observedLogin?.accessToken,
          observedLogin?.user.id, active.accessToken, active.user.id)) {
        loginGeneration++;
      }
      observedLogin = active;
      if (signedOut) localSignOutGeneration++;
      final refreshed = state.event == AuthChangeEvent.tokenRefreshed;

      if (changedAccount || replacedLogin || signedIn || signedOut) {
        accountOperations.invalidate();
        operationTicket = null;
        busy = false;
        subscriptions = null;
        accountSessions = null;
        newEmail.clear();
        entryPassword.clear();
        entryConfirmation.clear();
      }
      if (changedAccount || replacedLogin || signedIn || signedOut || refreshed) {
        mfaChecks.invalidate();
        needsMfa = false;
        factorId = null;
        verifiedFactorIds = [];
        accountRole = null;
      }
      if (changedAccount || replacedLogin || signedOut) {
        page = 'signin';
        recoveryEvent = null;
        recoveryCompletion = null;
        enrollId = null;
        qr = null;
        secret = null;
        message = '';
        passwordlessEmail = null;
        passwordlessCode.clear();
        for (final controller in [
          email, password, currentPassword, confirm, code, deletePassword, deleteConfirmation,
        ]) {
          controller.clear();
        }
      }

      final previousRecovery = recoveryEvent?.session;
      if (previousRecovery != null &&
          !sameIdentitySession(previousRecovery.accessToken, previousRecovery.user.id,
            active?.accessToken, active?.user.id)) {
        recoveryEvent = null;
        recoveryCompletion = null;
        if (page == 'reset') page = 'signin';
        password.clear();
        confirm.clear();
      }
      final incoming = state.session;
      if (state.event == AuthChangeEvent.passwordRecovery &&
          sameIdentitySession(incoming?.accessToken, incoming?.user.id,
            active?.accessToken, active?.user.id)) {
        if (recoveryCompletion == null) recoveryCompletion = auth.beginRecovery(state);
        recoveryEvent = state;
        page = 'reset';
      }
      setState(() {});
      if (active != null && (changedAccount || replacedLogin || signedIn || refreshed)) {
        unawaited(checkMfa());
      }
    }, onUnavailable: () {
      if (!mounted) return;
      // A failed SDK refresh is not a sign-out. Hide ordinary account
      // controls until the active session is verified again.
      mfaChecks.invalidate();
      setState(() {
        accountRole = null;
        needsMfa = false;
        factorId = null;
        verifiedFactorIds = [];
        accountSessions = null;
        subscriptions = null;
        enrollId = null;
        qr = null;
        secret = null;
        code.clear();
        message = 'Account access could not be checked. Please retry.';
      });
    });
    unawaited(checkMfa());
  }

  Future<void> checkMfa() async {
    final ticket = mfaChecks.begin();
    final started = supabase.auth.currentSession;
    final startedToken = started?.accessToken;
    final startedUser = started?.user.id;
    bool current() {
      final latest = supabase.auth.currentSession;
      return mounted && mfaChecks.isCurrent(ticket, startedToken, startedUser,
          latest?.accessToken, latest?.user.id);
    }

    // Any new check temporarily hides privileged account controls.
    if (mounted) setState(() {
      accountRole = null;
      needsMfa = false;
      factorId = null;
      verifiedFactorIds = [];
    });
    if (started == null) return;

    try {
      final factors = await auth.listFactors();
      if (!current()) return;
      // Read the assurance state only after the asynchronous factor lookup,
      // not from a possibly outdated token before the await.
      final level = auth.assurance;
      final ids = factors.totp
          .where((factor) => factor.status == FactorStatus.verified)
          .map((factor) => factor.id).toSet().toList();
      final pending = ids.isNotEmpty &&
        level.currentLevel != AuthenticatorAssuranceLevels.aal2;
      if (!current()) return;
      setState(() {
        factorId = chooseVerifiedFactor(ids, factorId);
        verifiedFactorIds = ids;
        needsMfa = pending;
        accountRole = null;
      });
      if (pending) return;

      try {
        final me = await api.request('GET', '/me');
        if (!current()) return;
        if (me.length == 2 && me['mfa_required'] == true &&
            ids.contains(me['mfa_factor_id'])) {
          setState(() => needsMfa = true);
          return;
        }
        final role = me['role'];
        if (me['id'] != startedUser || role is! String ||
            !const ['customer','admin','owner'].contains(role)) {
          throw StateError('Account role verification unavailable.');
        }
        setState(() => accountRole = role);
      } catch (_) {
        if (current()) setState(() => accountRole = null);
      }
    } catch (_) {
      if (current()) setState(() {
        accountRole = null;
        needsMfa = false;
        message = 'MFA check unavailable. Please retry.';
      });
    }
  }

  Future<void> perform(Future<void> Function() operation) async {
    final ticket = accountOperations.begin();
    if (ticket == null || !mounted) return;
    operationTicket = ticket;
    setState(() { busy = true; message = ''; });
    try {
      await operation();
    } on AuthException catch (e) {
      if (mounted && accountOperations.isCurrent(ticket)) {
        setState(() => message = e.message);
      }
    } catch (e) {
      if (mounted && accountOperations.isCurrent(ticket)) {
        setState(() => message = e.toString());
      }
    } finally {
      if (accountOperations.finish(ticket)) {
        operationTicket = null;
        if (mounted) setState(() => busy = false);
      }
    }
  }

  Future<void> register() => perform(() async {
    final ticket = operationTicket;
    await auth.register(email.text, entryPassword.text, entryConfirmation.text);
    if (mounted && ticket != null && accountOperations.isCurrent(ticket)) {
      entryPassword.clear();
      entryConfirmation.clear();
      setState(() => message = 'If eligible, you’ll receive a verification email with the next step.');
    }
  });

  Future<void> signin() => perform(() async {
    await auth.signIn(email.text, entryPassword.text);
    await checkMfa();
  });

  Future<void> requestAccountEmail({required bool recovery}) => perform(() async {
    final ticket = operationTicket!;
    var receipt = neutralRecoveryEmailReceipt;
    try {
      if (recovery) {
        await auth.requestRecovery(email.text);
      } else {
        await auth.resendVerification(email.text);
      }
    } on AuthException catch (error) {
      if (!neutralRecoveryEmailStatus(error.statusCode)) {
        receipt = unavailableRecoveryEmailReceipt;
      }
    } catch (_) {
      receipt = unavailableRecoveryEmailReceipt;
    }
    if (mounted && accountOperations.isCurrent(ticket)) {
      setState(() => message = receipt);
    }
  });

  Future<void> resend() => requestAccountEmail(recovery: false);

  Future<void> forgot() => requestAccountEmail(recovery: true);

  Future<void> savePassword() => perform(() async {
    final started = supabase.auth.currentSession;
    final generation = loginGeneration;
    void clearPasswordFields() {
      password.clear(); confirm.clear(); currentPassword.clear();
    }
    bool sameActiveSession() {
      final active = supabase.auth.currentSession;
      return sameIdentitySession(started?.accessToken, started?.user.id,
        active?.accessToken, active?.user.id);
    }
    if (page == 'reset') {
      final recovery = recoveryCompletion;
      if (recovery == null) throw StateError('Start password recovery again.');
      try {
        await recovery.complete(
          password: recovery.passwordUpdated ? null : password.text,
          confirmation: recovery.passwordUpdated ? null : confirm.text,
        );
      } finally {
        if (mounted && identical(recoveryCompletion, recovery) &&
            recovery.passwordUpdated) {
          password.clear();
          confirm.clear();
          setState(() {});
        }
      }
    } else {
      final validation = newPasswordValidation(password.text, confirm.text);
      if (validation != null) throw StateError(validation);
      if (currentPassword.text.isEmpty) throw StateError('Enter your current password.');
      final current = currentPassword.text;
      final replacement = password.text;
      final ticket = operationTicket!;
      final proof = await identityCaptchaToken(widget.requestCaptcha, IdentityCaptchaAction.changePassword);
      if (!mounted || !accountOperations.isCurrent(ticket) || started == null ||
          !sameActiveSession()) return;
      try {
        final changed = await requestForSession(started, 'POST', '/auth/change-password', {
          'current_password': current, 'new_password': replacement,
          if (proof != null) 'captchaToken': proof,
        });
        if (!confirmedPasswordAndSessionRevocation(changed)) {
          throw StateError('Password change status is unknown. Check which password works before trying again.');
        }
      } on IdentityRequestException catch (error) {
        if (error.error == 'too_many_requests') {
          throw StateError('Too many password verification attempts. Try again later.');
        }
        if (error.error == 'password_proof_unavailable') {
          throw StateError('Password verification is temporarily unavailable. Your password was not changed.');
        }
        if (error.error == 'password_reauthentication_required') {
          throw StateError('Sign in again, complete any authenticator check, then change your password.');
        }
        if (error.error == 'password_changed_session_revoke_unconfirmed') {
          if (!mounted || !accountOperations.isCurrent(ticket) || !sameActiveSession()) return;
          clearPasswordFields();
          setState(() => message = 'Your password changed, but signing out prior sessions could not be verified. Sign in with the new password and review active sessions.');
          return;
        }
        if (error.error == 'password_update_unconfirmed') {
          throw StateError('The password change could not be confirmed. Check which password works before trying again.');
        }
        if (error.error == 'new_password_not_accepted') {
          throw StateError('Choose a different password that meets the account password rules.');
        }
        rethrow;
      }
      if (!mounted || !accountOperations.isCurrent(ticket) ||
          generation != loginGeneration || !sameActiveSession()) return;
      final priorSignOutGeneration = localSignOutGeneration;
      var sdkCompleted = false;
      try {
        await supabase.auth.signOut(scope: SignOutScope.local);
        sdkCompleted = true;
      } catch (_) {
        // GoTrue may remove local state and emit signedOut before a provider
        // request finishes. The API already proved remote revocation.
      }
      if (!mounted || generation != loginGeneration ||
          (supabase.auth.currentSession != null && !sameActiveSession())) return;
      if (!confirmedLocalPasswordSignOut(
          hasSession: supabase.auth.currentSession != null,
          sdkCompleted: sdkCompleted,
          signOutObserved: localSignOutGeneration != priorSignOutGeneration)) {
        if (supabase.auth.currentSession != null && !accountOperations.isCurrent(ticket)) return;
        clearPasswordFields();
        setState(() => message = 'Prior sessions were signed out, but sign-out on this device could not be verified. Sign out here, then use the new password.');
        return;
      }
    }
    if (!mounted || generation != loginGeneration ||
        (supabase.auth.currentSession != null && !sameActiveSession())) return;
    clearPasswordFields();
    setState(() { page = 'signin'; message = 'Password updated.'; });
  });

  Future<void> stepUpOwner() => perform(() async {
    final id = factorId;
    final ticket = operationTicket;
    final started = supabase.auth.currentSession;
    if (id == null || accountRole != 'owner') throw StateError('Owner MFA not configured.');
    if (ticket == null || started == null) return;

    bool current() {
      final latest = supabase.auth.currentSession;
      return mounted && accountOperations.isCurrent(ticket) && sameIdentitySession(
        started.accessToken, started.user.id, latest?.accessToken, latest?.user.id);
    }

    final enteredCode = code.text;
    final accepted = await confirmOwnerStepUp(
      isCurrent: current,
      verifyFactor: () async { await auth.verifyTotp(id, enteredCode); },
      clearCode: code.clear,
      confirmWithServer: () => api.readOwnerStepUp(started),
    );
    if (accepted && current()) {
      setState(() => message = 'Fresh owner verification accepted.');
    }
  });

  Future<void> startMfa() => perform(() async {
    final ticket = operationTicket!;
    final started = supabase.auth.currentSession;
    if (started == null) return;
    final level = auth.assurance;
    if (!canEnrollBackupFactor(verifiedFactorIds.isNotEmpty,
        level.currentLevel == AuthenticatorAssuranceLevels.aal2)) {
      throw StateError('Verify an existing authenticator before adding a backup.');
    }
    final r = await auth.enrollTotp(
      verifiedFactorIds.isEmpty ? 'TrillionAI Identity' : 'TrillionAI backup authenticator');
    final active = supabase.auth.currentSession;
    if (!mounted || !accountOperations.isCurrent(ticket) ||
        !sameIdentitySession(started.accessToken, started.user.id,
          active?.accessToken, active?.user.id)) return;
    setState(() {
      enrollId = r.id;
      qr = r.totp?.uri;
      secret = r.totp?.secret;
    });
  });

  Future<void> verifyMfa(String id) => perform(() async {
    final started = supabase.auth.currentSession;
    if (started == null) return;
    await auth.verifyTotp(id, code.text);
    final active = supabase.auth.currentSession;
    if (!mounted || !sameIdentitySession(started.accessToken, started.user.id,
      active?.accessToken, active?.user.id)) return;
    code.clear();
    setState(() { enrollId = null; qr = null; secret = null; });
    await checkMfa();
  });

  Future<void> changeEmail() => perform(() async {
    final ticket = operationTicket!;
    await auth.requestEmailChange(newEmail.text);
    if (mounted && accountOperations.isCurrent(ticket)) {
      newEmail.clear();
      setState(() => message = 'Email change requested. Follow the provider’s verification instructions to complete it.');
    }
  });

  Future<void> disableMfa() => perform(() async {
    final ticket = operationTicket!;
    final started = supabase.auth.currentSession;
    bool current() {
      final latest = supabase.auth.currentSession;
      return mounted && accountOperations.isCurrent(ticket) && sameIdentitySession(
        started?.accessToken, started?.user.id, latest?.accessToken, latest?.user.id);
    }
    if (accountRole != 'customer' ||
        auth.assurance.currentLevel != AuthenticatorAssuranceLevels.aal2) {
      throw StateError('A verified customer session is required to remove an authenticator.');
    }
    final id = factorId;
    if (id == null) return;
    final approved = await showDialog<bool>(context: context, builder: (ctx) =>
      AlertDialog(title: const Text('Remove authenticator?'),
        content: const Text('This reduces your account protection. Owner accounts should keep MFA enabled.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Remove')),
        ]));
    if (approved != true || !current()) return;
    final profile = await api.request('GET', '/me');
    if (!current()) return;
    if (profile['role'] != 'customer' ||
        auth.assurance.currentLevel != AuthenticatorAssuranceLevels.aal2) {
      throw StateError('A verified customer session is required to remove an authenticator.');
    }
    await supabase.auth.mfa.unenroll(id);
    if (!current()) return;
    await supabase.auth.refreshSession();
    if (current()) await checkMfa();
  });

  Widget connectedAccounts() {
    final session = auth.session;
    if (session == null) return const SizedBox.shrink();
    final id = clientSessionId(session.accessToken);
    if (id == null) return const SizedBox.shrink();
    return ConnectedAccounts(
      key: ValueKey('connected:${session.user.id}:$id'),
      load: () => auth.listConnectedAccounts(expectedSession: session),
    );
  }

  Widget profileEditor() {
    final started = supabase.auth.currentSession;
    if (started == null) return const SizedBox.shrink();
    final sessionId = clientSessionId(started.accessToken);
    if (sessionId == null) return const Text('Profile requires a verified session.');
    return ProfileEditor(
      key: ValueKey('profile:${started.user.id}:$sessionId'),
      accountBusy: busy,
      request: (method, [body]) {
        final current = supabase.auth.currentSession;
        if (!sameIdentitySession(started.accessToken, started.user.id,
            current?.accessToken, current?.user.id)) {
          return Future.error(StateError('Session changed. Please retry.'));
        }
        return api.requestAccountProfile(method, body);
      },
    );
  }

  Widget communicationPreferences() {
    final started = supabase.auth.currentSession;
    if (started == null) return const SizedBox.shrink();
    final sessionId = clientSessionId(started.accessToken);
    if (sessionId == null) return const SizedBox.shrink();
    return CommunicationPreferences(
      key: ValueKey('comms:${started.user.id}:$sessionId'),
      accountBusy: busy,
      request: (method, [body]) {
        final current = supabase.auth.currentSession;
        if (!sameIdentitySession(started.accessToken, started.user.id,
            current?.accessToken, current?.user.id)) {
          return Future.error(StateError('Session changed. Please retry.'));
        }
        return api.requestCommunicationPreferences(method, body);
      },
    );
  }

  Future<void> listSubscriptions() => perform(() async {
    final ticket = operationTicket!;
    final result = await api.request('GET', '/account/subscriptions');
    if (!mounted || !accountOperations.isCurrent(ticket)) return;
    final rows = result['subscriptions'];
    if (rows is! List<dynamic>) throw StateError('Invalid subscriptions response.');
    setState(() => subscriptions = rows);
  });

  Future<void> cancelSubscription(String id) => perform(() async {
    final ticket = operationTicket!;
    final result = await api.request('POST',
      '/account/subscriptions/' + Uri.encodeComponent(id) + '/cancel');
    if (!mounted || !accountOperations.isCurrent(ticket)) return;
    if (result['cancelled'] != true) throw StateError('Cancellation not confirmed.');
    setState(() { subscriptions = null; message = 'Cancellation confirmed. Refresh subscriptions to verify status.'; });
  });

  Future<void> exportData() => perform(() async {
    final ticket = operationTicket!;
    final started = supabase.auth.currentSession;
    if (started == null) return;
    bool current() {
      final active = supabase.auth.currentSession;
      return mounted && accountOperations.isCurrent(ticket) && sameIdentitySession(
        started.accessToken, started.user.id, active?.accessToken, active?.user.id,
      );
    }
    final agreed = await confirmPrivateExportCopy(context);
    if (!agreed || !current()) return;
    final data = await requestForSession(started, 'GET', '/account/export');
    if (!current()) return;
    if (!receivedOwnAccountExport(data, started.user.id)) {
      setState(() => message = 'Identity could not verify this export. Nothing was copied.');
      return;
    }
    try {
      await Clipboard.setData(ClipboardData(
        text: const JsonEncoder.withIndent('  ').convert(data)));
    } catch (_) {
      if (current()) setState(() => message = 'Could not confirm that Identity data was copied.');
      return;
    }
    if (!current()) return;
    setState(() => message = 'Identity data copied to the system clipboard.');
  });

  Future<void> deleteAccount() => perform(() async {
    final ticket = operationTicket!;
    final passwordForDeletion = deletePassword.text;
    if (passwordForDeletion.isEmpty || deleteConfirmation.text != 'DELETE') {
      throw StateError('Enter current password and type DELETE to confirm.');
    }
    Future<Map<String, dynamic>> remove({bool acknowledgeStore = false}) async {
      final proof = await identityCaptchaToken(widget.requestCaptcha, IdentityCaptchaAction.deleteAccount);
      if (!mounted || !accountOperations.isCurrent(ticket)) {
        throw StateError('Session changed. Please retry.');
      }
      return api.request('DELETE', '/account', {
        'password': passwordForDeletion, 'confirm': 'DELETE',
        if (proof != null) 'captchaToken': proof,
        if (acknowledgeStore) 'acknowledge_store_subscriptions': true,
      });
    }

    Map<String, dynamic> result;
    try {
      result = await remove();
    } on IdentityRequestException catch (error) {
      if (error.status != 409 ||
          error.error != 'store_subscription_needs_cancellation') rethrow;
      if (!mounted || !accountOperations.isCurrent(ticket)) return;
      final urls = (error.data['manageUrls'] as List<dynamic>? ?? [])
          .whereType<String>().where((url) => url.isNotEmpty).join('\\n');
      final confirmed = await showDialog<bool>(context: context, builder: (ctx) =>
        AlertDialog(title: const Text('Store subscription warning'),
          content: Text('Deleting your account does NOT cancel Apple/Google subscriptions. '
            'Cancel them through your app store.\\n$urls\\n\\nDelete the account anyway?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Keep account')),
            TextButton(onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Delete anyway')),
          ]));
      if (confirmed != true || !mounted || !accountOperations.isCurrent(ticket)) return;
      result = await remove(acknowledgeStore: true);
    }
    if (!mounted || !accountOperations.isCurrent(ticket)) return;
    if (result['deleted'] != true) throw StateError('Deletion not confirmed.');
    await supabase.auth.signOut(scope: SignOutScope.local);
    if (mounted && accountOperations.isCurrent(ticket)) {
      setState(() => message = 'Account deletion confirmed.');
    }
  });

  Widget field(String label, TextEditingController controller,
      {bool obscured = false, bool newPassword = false, bool showStrength = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: obscured
      ? PasswordField(key: ValueKey((page, label)), label: label,
          controller: controller, isNewPassword: newPassword, showStrength: showStrength)
      : TextField(controller: controller,
          decoration: InputDecoration(labelText: label, border: const OutlineInputBorder())),
  );

  Future<void> requestPasswordless() => perform(() async {
    final ticket = operationTicket!;
    final address=email.text.trim().toLowerCase();
    if(!address.contains('@'))throw StateError('Enter a valid email.');
    if (supabase.auth.currentSession != null) throw StateError('Sign out first.');
    var deliveryUnconfirmed = false;
    try {
      final proof = await identityCaptchaToken(widget.requestCaptcha, IdentityCaptchaAction.emailCode);
      if (!mounted || !accountOperations.isCurrent(ticket) ||
          supabase.auth.currentSession != null) return;
      await api.publicPost('/auth/passwordless/email', {
        'email': address, if (proof != null) 'captchaToken': proof,
      });
    } on IdentityRequestException catch (e) {
      if (e.status == 429) throw StateError('Too many requests. Try again later.');
      if (e.status != 0) throw StateError('Email delivery unavailable. Try again later.');
      deliveryUnconfirmed = true;
    }
    if (!mounted || !accountOperations.isCurrent(ticket) ||
        supabase.auth.currentSession != null || email.text.trim().toLowerCase() != address) return;
    setState((){passwordlessEmail=address;passwordlessCode.clear();message=deliveryUnconfirmed
      ?'Email delivery could not be confirmed. If a code arrives, enter it below.'
      :'If eligible, check your email for a sign-in code.';});
  });
  Future<void> verifyPasswordless() => perform(() async {
    final ticket = operationTicket!;
    final address=passwordlessEmail;
    if(address==null||address!=email.text.trim().toLowerCase())throw StateError('Request a code for this address first.');
    final value=passwordlessCode.text.trim();
    if (!RegExp(r'^[0-9]{6,10}$').hasMatch(value)) {
      throw StateError('Enter a valid email code.');
    }
    final result = await verifyEmailSignInCode(() =>
      supabase.auth.verifyOTP(email: address, token: value, type: OtpType.email),
      email: address);
    if (!mounted) return;

    final latest = supabase.auth.currentSession;
    final sameForm = passwordlessEmail == address &&
        email.text.trim().toLowerCase() == address &&
        passwordlessCode.text.trim() == value;
    final verified = result.session;
    if (verified == null) {
      if (accountOperations.isCurrent(ticket) && sameForm && latest == null) {
        setState(() => message = result.message ?? 'Verification is temporarily unavailable.');
      }
      return;
    }
    if (!sameIdentitySession(verified.accessToken, verified.user.id,
        latest?.accessToken, latest?.user.id)) return;
    if (sameForm) {
      passwordlessCode.clear();
      setState(() => passwordlessEmail = null);
    }
    await checkMfa();
  });

  Future<void> requestRegistrationCode({required bool resend}) => perform(() async {
    final ticket = operationTicket!;
    final address = email.text.trim().toLowerCase();
    if (!address.contains('@') || address.length > 254) {
      throw StateError('Enter a valid email.');
    }
    if (supabase.auth.currentSession != null) throw StateError('Sign out first.');
    var deliveryUnconfirmed = false;
    try {
      final proof = await identityCaptchaToken(widget.requestCaptcha, IdentityCaptchaAction.signUp);
      if (!mounted || !accountOperations.isCurrent(ticket) ||
          supabase.auth.currentSession != null) return;
      await api.publicPost('/auth/passwordless/register', {
        'email': address, if (proof != null) 'captchaToken': proof,
      });
    } on IdentityRequestException catch (e) {
      if (e.status == 429) throw StateError('Too many requests. Try again later.');
      if (e.status != 0) throw StateError('Email delivery unavailable. Try again later.');
      deliveryUnconfirmed = true;
    }
    if (!mounted || !accountOperations.isCurrent(ticket) ||
        supabase.auth.currentSession != null || email.text.trim().toLowerCase() != address) return;
    setState(() {
      registrationEmailSent = address;
      if (!resend) registrationCodeController.clear();
      message = deliveryUnconfirmed
        ? 'Email delivery could not be confirmed. If a code arrives, enter it below.'
        : 'If eligible, check your email for a registration code.';
    });
  });

  Future<void> verifyRegistrationCode() => perform(() async {
    final ticket = operationTicket!;
    final address = registrationEmailSent;
    if (address == null || address != email.text.trim().toLowerCase()) {
      throw StateError('Request a code for this address first.');
    }
    final value = registrationCodeController.text.trim();
    if (!emailSignInCodeShape(value)) throw StateError('Enter a valid email code.');
    final result = await verifyEmailSignInCode(() =>
      supabase.auth.verifyOTP(email: address, token: value, type: OtpType.email),
      email: address);
    if (!mounted) return;
    final latest = supabase.auth.currentSession;
    final sameForm = registrationEmailSent == address &&
        email.text.trim().toLowerCase() == address &&
        registrationCodeController.text.trim() == value;
    final verified = result.session;
    if (verified == null) {
      if (accountOperations.isCurrent(ticket) && sameForm && latest == null) {
        setState(() => message = result.message ?? 'Verification is temporarily unavailable.');
      }
      return;
    }
    if (!sameIdentitySession(verified.accessToken, verified.user.id,
        latest?.accessToken, latest?.user.id)) return;
    if (sameForm) {
      registrationCodeController.clear();
      setState(() => registrationEmailSent = null);
    }
    await checkMfa();
  });

  void selectAuthPage(String next) {
    if (next == page || busy) return;
    entryPassword.clear();
    entryConfirmation.clear();
    registrationCodeController.clear();
    setState(() {
      page = next;
      registrationEmailSent = null;
      if (next != 'signup') registrationCode = false;
    });
  }

  Widget authForm() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Text(page == 'signup' ? 'Create account' : page == 'forgot'
      ? 'Forgot password' : page == 'resend' ? 'Resend verification' : 'Sign in',
      style: Theme.of(context).textTheme.headlineSmall),
    if (page == 'signin' || (page == 'signup' && !registrationCode))
      IdentityCredentialFields(
        key: ValueKey(page), email: email, password: entryPassword,
        confirmation: entryConfirmation, registration: page == 'signup',
      )
    else if (page != 'signup') field('Email', email),
    if (!(page == 'signup' && registrationCode))
      FilledButton(onPressed: busy ? null : page == 'signup' ? register :
        page == 'forgot' ? forgot : page == 'resend' ? resend : signin,
        child: Text(page == 'signup' ? 'Create account' : page == 'forgot'
          ? 'Send recovery email' : page == 'resend' ? 'Resend email' : 'Sign in')),
    if (page == 'signup') ...[
      TextButton(onPressed: busy ? null : () => setState(() {
        registrationCode = !registrationCode;
        registrationEmailSent = null;
        registrationCodeController.clear();
        entryPassword.clear();
        entryConfirmation.clear();
      }), child: Text(registrationCode ? 'Use a password instead' : 'Register with an email code')),
      if (registrationCode) ...[
        field('Email', email),
        FilledButton(onPressed: busy ? null : () => requestRegistrationCode(resend: false),
          child: const Text('Email me a registration code')),
        if (registrationEmailSent != null) ...[
          field('Registration code', registrationCodeController),
          OutlinedButton(onPressed: busy ? null : verifyRegistrationCode,
            child: const Text('Verify registration code')),
          OutlinedButton(onPressed: busy ? null : () => requestRegistrationCode(resend: true),
            child: const Text('Resend registration code')),
        ],
      ],
    ],
    if(page=='signin') ...[
      OutlinedButton(onPressed:busy?null:requestPasswordless,child:const Text('Send passwordless sign-in email')),
      if(passwordlessEmail!=null)...[
        field('Email code (if included)',passwordlessCode),
        OutlinedButton(onPressed:busy?null:verifyPasswordless,child:const Text('Verify email code')),
      ],
    ],
    if (page == 'signup' && nativeSignupWaitlistEnabled)
      SignupWaitlist(submit: (request) => api.publicPost('/auth/waitlist', request)),
    Wrap(children: [
      TextButton(onPressed: busy ? null : () => selectAuthPage('signup'), child: const Text('Create account')),
      TextButton(onPressed: busy ? null : () => selectAuthPage('signin'), child: const Text('Sign in')),
      TextButton(onPressed: busy ? null : () => selectAuthPage('forgot'), child: const Text('Forgot password')),
      TextButton(onPressed: busy ? null : () => selectAuthPage('resend'), child: const Text('Resend verification')),
    ]),
  ]);

  Future<void> reportLostAuthenticators() => perform(() async {
    final ticket = operationTicket!;
    final started = supabase.auth.currentSession;
    if (started == null || !mounted || !accountOperations.isCurrent(ticket)) return;
    final response = await requestForSession(started, 'POST', '/account/mfa/recovery-request', {});
    final active = supabase.auth.currentSession;
    if (!mounted || !accountOperations.isCurrent(ticket) ||
        !sameIdentitySession(started.accessToken, started.user.id,
          active?.accessToken, active?.user.id)) return;
    if (response['requested'] != true) {
      throw StateError('Recovery intake was not confirmed.');
    }
    setState(() =>
      message = 'Lost-factor request recorded. Your account remains protected; MFA was not reset.');
  });

  Widget mfaForm() => Column(children: [
    const Text('Enter the six-digit code from your authenticator app.'),
    if (verifiedFactorIds.length > 1)
      DropdownButton<String>(
        value: factorId,
        isExpanded: true,
        items: [
          for (var index = 0; index < verifiedFactorIds.length; index++)
            DropdownMenuItem<String>(
              value: verifiedFactorIds[index],
              child: Text('Authenticator ${index + 1}')),
        ],
        onChanged: busy ? null : (id) => setState(() { factorId = id; code.clear(); }),
      ),
    field('Code', code),
    FilledButton(onPressed: busy || factorId == null ? null : () => verifyMfa(factorId!),
      child: const Text('Verify authenticator')),
    const Text('Use your backup authenticator if the primary device is lost. Password recovery does not disable MFA.'),
    OutlinedButton(onPressed: busy ? null : reportLostAuthenticators,
      child: const Text('I lost access to every authenticator')),
    const Text('This records a security-review request only. It does not unlock the account or reset MFA.'),
    TextButton(onPressed: () => perform(() async {
      await supabase.auth.signOut(); await checkMfa();
    }), child: const Text('Sign out')),
  ]);

  Future<void> revokeSessions(SignOutScope scope) => perform(() async {
    if (scope != SignOutScope.others && scope != SignOutScope.global) {
      throw const FormatException('Unexpected sign-out scope.');
    }
    final started = supabase.auth.currentSession;
    final ticket = operationTicket!;
    if (started == null) return;
    bool current() {
      final active = supabase.auth.currentSession;
      return mounted && accountOperations.isCurrent(ticket) &&
        sameIdentitySession(started.accessToken,started.user.id,active?.accessToken,active?.user.id);
    }
    final approved = await showDialog<bool>(context: context, builder: (ctx) =>
      AlertDialog(title: const Text('Sign out devices?'),
        content: Text(scope == SignOutScope.others
          ? 'All other devices will be signed out. This device stays signed in.'
          : 'All devices, including this one, will be signed out.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Sign out')),
        ]));
    if (approved != true || !current()) return;
    final outcome = await confirmScopedSessionSignOut(
      scope:scope == SignOutScope.others ? 'others' : 'global',
      isCurrent:current,
      request:(scope)=>requestForSession(started,'POST','/auth/logout',{'scope':scope}),
      clearLocal:() async {
        if (!current()) return;
        await supabase.auth.signOut(scope:SignOutScope.local);
      },
    );
    if (!current()) return;
    if (outcome == ConfirmedSessionSignOut.otherSessions) {
      setState(() { accountSessions = null; message = 'Other sessions signed out.'; });
    } else if (outcome == ConfirmedSessionSignOut.serverConfirmedLocalUnconfirmed) {
      setState(() => message = 'The server ended the sessions, but this device could not clear local sign-in.');
    }
  });

  Future<void> loadAccountSessions() => perform(() async {
    final session = supabase.auth.currentSession;
    final ticket = operationTicket!;
    if (session == null) return;
    final id = clientSessionId(session.accessToken);
    setState(() => accountSessions = null);
    if (id == null) throw StateError('Session inventory could not be verified.');
    final result = await api.readAccountSessions(session);
    if (!mounted || !accountOperations.isCurrent(ticket)) return;
    final rows = readSessionInventory(result,id);
    if (rows == null) throw StateError('Session inventory could not be verified.');
    setState(() => accountSessions = rows);
  });

  Future<void> revokeAccountSession(String id) => perform(() async {
    final session = supabase.auth.currentSession;
    final ticket = operationTicket!;
    if (session == null ||
        !(accountSessions?.any((r) => r['id'] == id && r['current_session'] == false) ?? false)) return;
    final approved = await showDialog<bool>(context: context, builder: (ctx) =>
      AlertDialog(title: const Text('Revoke this session?'), actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Revoke')),
      ]));
    final active = supabase.auth.currentSession;
    if (approved != true || !mounted || !accountOperations.isCurrent(ticket) ||
        !sameIdentitySession(session.accessToken,session.user.id,active?.accessToken,active?.user.id)) return;
    try {
      await api.revokeAccountSession(id);
    } catch (_) {
      if (!mounted || !accountOperations.isCurrent(ticket)) return;
      setState(() {
        accountSessions = null;
        message = 'Session revocation could not be verified. Reload sessions before trying again.';
      });
      return;
    }
    if (!mounted || !accountOperations.isCurrent(ticket)) return;
    setState(() {
      accountSessions?.removeWhere((row) => row['id'] == id);
      message = 'Session revoked.';
    });
  });

  Widget recordedPasswordSignIns() {
    final started = supabase.auth.currentSession;
    if (started == null) return const SizedBox.shrink();
    final id = clientSessionId(started.accessToken);
    if (id == null) return const SizedBox.shrink();
    return RecordedPasswordSignIns(
      key: ValueKey((started.user.id, id)),
      load: () => api.readRecordedPasswordSignIns(started),
    );
  }

  Future<Map<String,dynamic>> requestForSession(Session session,String method,String path,[Object? data]) {
    final active = supabase.auth.currentSession;
    if (!sameIdentitySession(session.accessToken,session.user.id,active?.accessToken,active?.user.id)) {
      throw StateError('Session changed. Please retry.');
    }
    return api.request(method,path,data);
  }

  Widget supportView() {
    final session = supabase.auth.currentSession;
    final id = session == null ? null : clientSessionId(session.accessToken);
    if (!nativeSupportView || session == null || id == null) return const SizedBox.shrink();
    if (accountRole == 'customer') {
      Future<Map<String,dynamic>> consent({required bool revoke}) {
        final now=supabase.auth.currentSession;
        if (!sameIdentitySession(session.accessToken,session.user.id,
            now?.accessToken,now?.user.id)) {
          throw StateError('Session changed. Please retry.');
        }
        return api.requestSupportConsent(revoke:revoke);
      }
      return CustomerSupportConsent(key:ValueKey(('consent',session.user.id,id)),
        open:()=>consent(revoke:false),
        revoke:() async { await consent(revoke:true); });
    }
    if (accountRole == 'owner' && auth.assurance.currentLevel == AuthenticatorAssuranceLevels.aal2) {
      return OwnerSupportView(key:ValueKey(('review',session.user.id,id)),
        load:(grantId) {
          final now=supabase.auth.currentSession;
          if (!sameIdentitySession(session.accessToken,session.user.id,
              now?.accessToken,now?.user.id)) {
            throw StateError('Session changed. Please retry.');
          }
          return api.readSupportView(grantId);
        });
    }
    return const SizedBox.shrink();
  }

  Widget domainJoinIntake() {
    final session = supabase.auth.currentSession;
    final id = session == null ? null : clientSessionId(session.accessToken);
    if (!nativeDomainJoinIntake || session == null || id == null) return const SizedBox.shrink();
    return DomainJoinIntake(key:ValueKey((session.user.id,id)),
      submit:() => requestForSession(session,'POST','/v1/domain-join-requests',<String,dynamic>{}));
  }

  Widget recoveryApproval() {
    final session=supabase.auth.currentSession;
    final id=session==null?null:clientSessionId(session.accessToken);
    if(session==null||id==null)return const SizedBox.shrink();
    return RecoveryApproval(key:ValueKey(('recovery-approval',session.user.id,id)),api:api,
      sessionAccessToken:session.accessToken,sessionUserId:session.user.id);
  }

  Widget teamAdministration() {
    final session = supabase.auth.currentSession;
    final id = session == null ? null : clientSessionId(session.accessToken);
    if (session == null || id == null) return const SizedBox.shrink();
    bool current() {
      final latest=supabase.auth.currentSession;
      return sameIdentitySession(session.accessToken,session.user.id,
          latest?.accessToken,latest?.user.id);
    }
    return TeamAdministration(key:ValueKey(('team',session.user.id,id)),
      request:(method,path,body)=>requestForSession(session,method,path,body),
      requestMutation:(method,path,status,body) {
        if (!current()) throw StateError('Session changed. Please retry.');
        return api.requestTeamMutation(method,path,status,body);
      },
      isCurrentSession:current,
      domainReview: !nativeDomainJoinReview ? null : (organisation) =>
        DomainJoinReview(key:ValueKey((session.user.id,id,organisation)),
          load:(after) => requestForSession(session,'GET',domainJoinReviewPath(organisation,after))));
  }

  Widget organisationInvitations() {
    final started = supabase.auth.currentSession;
    final id = started == null ? null : clientSessionId(started.accessToken);
    if (started == null || id == null) return const SizedBox.shrink();
    return OrganisationInvitations(
      key: ValueKey((started.user.id, id)),
      request: (method, path, body) => requestForSession(started, method, path, body),
      isCurrentSession: () {
        final active = supabase.auth.currentSession;
        return sameIdentitySession(started.accessToken, started.user.id,
          active?.accessToken, active?.user.id);
      },
    );
  }

  Widget developerApplications() {
    final started = supabase.auth.currentSession;
    final id = started == null ? null : clientSessionId(started.accessToken);
    if (started == null || id == null) return const SizedBox.shrink();
    bool current() {
      final active = supabase.auth.currentSession;
      return sameIdentitySession(started.accessToken, started.user.id,
        active?.accessToken, active?.user.id);
    }
    return DeveloperApplications(
      key: ValueKey(('clients', started.user.id, id)),
      request: (method, path, body) => requestForSession(started, method, path, body),
      requestMutation: (method, path, status, body) {
        if (!current()) throw StateError('Session changed. Please retry.');
        return api.requestDeveloperMutation(method,path,status,body);
      },
      isCurrentSession: current,
    );
  }

  Widget accountForm() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Text(supabase.auth.currentUser?.email ?? 'Account'),
    AccountFirstSteps(
      key: ValueKey(supabase.auth.currentUser?.id),
      verifiedRole: accountRole,
      emailConfirmedAt: supabase.auth.currentUser?.emailConfirmedAt,
    ),
    const Divider(),
    domainJoinIntake(),
    supportView(),
    teamAdministration(),
    developerApplications(),
    const Divider(),
    organisationInvitations(),
    const Divider(),
    const Text('Session management'),
    OutlinedButton(onPressed: busy ? null : loadAccountSessions,
      child: const Text('View or refresh sessions')),
    if (accountSessions != null)
      for (final row in accountSessions!)
        ListTile(
          title: Text(row['current_session'] == true ? 'Current session'
            : row['session_kind'] == 'connected_application' ? 'Connected application session' : 'Other session'),
          subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(DateTime.tryParse(row['created_at']?.toString() ?? '')?.toLocal().toString() ?? 'Creation time unavailable'),
            if (DateTime.tryParse(row['last_refreshed_at']?.toString() ?? '') case final DateTime refreshed)
              Text('Last refresh: ${refreshed.toLocal()}'),
          ]),
          trailing: row['current_session'] == true || row['id'] is! String ? null :
            TextButton(onPressed: busy ? null : () => revokeAccountSession(row['id'] as String), child: const Text('Revoke')),
        ),
    OutlinedButton(onPressed: busy ? null : () => revokeSessions(SignOutScope.others),
      child: const Text('Sign out other devices')),
    OutlinedButton(onPressed: busy ? null : () => revokeSessions(SignOutScope.global),
      child: const Text('Sign out all devices')),
    const Text('Revoked sessions cannot refresh. Existing access tokens may remain valid until expiry.'),
    recordedPasswordSignIns(),
    const Divider(),
    const Text('Account security'),
    if (enrollId == null)
      FilledButton(onPressed: busy ? null : startMfa,
        child: Text(verifiedFactorIds.isEmpty
            ? 'Enable authenticator MFA' : 'Enroll backup authenticator')),
    if (enrollId != null) ...[
      const Text('Scan with an authenticator app, or enter the secret:'),
      if (qr != null) SizedBox(height: 190, child: QrImageView(data: qr!)),
      if (secret != null) SelectableText(secret!),
      field('Code', code),
      FilledButton(onPressed: busy ? null : () => verifyMfa(enrollId!),
        child: const Text('Confirm authenticator')),
    ],
    if (factorId != null) ...[
      Text('${verifiedFactorIds.length} verified authenticator(s) enrolled.'),
      if (verifiedFactorIds.length == 1)
        const Text('Enroll a backup authenticator on a separate device. Identity does not offer recovery codes.'),
      if (verifiedFactorIds.length > 1)
        const Text('Either verified authenticator can complete MFA. Keep both devices secure.'),
      if (accountRole == 'customer')
        TextButton(onPressed: busy ? null : disableMfa,
          child: const Text('Remove selected authenticator')),
    ],
    if (accountRole == 'owner' && factorId != null) ...[
      const Divider(),
      const Text('Private owner verification'),
      recoveryApproval(),
      const Text('A fresh authenticator challenge is required for privileged actions.'),
      field('Owner verification code', code),
      FilledButton(onPressed: busy ? null : stepUpOwner,
        child: const Text('Verify owner access')),
    ],
    const Divider(),
    connectedAccounts(),
    profileEditor(),
    communicationPreferences(),
    const Divider(),
    field('New email', newEmail),
    FilledButton(onPressed: busy ? null : changeEmail, child: const Text('Change email')),
    const Divider(),
    FilledButton(onPressed: busy ? null : listSubscriptions,
      child: const Text('Manage subscriptions')),
    if (subscriptions != null)
      for (final raw in subscriptions!)
        if (raw is Map<String, dynamic>)
          ListTile(
            title: Text(raw['plan']?.toString() ?? 'Subscription'),
            subtitle: Text(raw['status']?.toString() ?? ''),
            trailing: raw['store'] == 'direct' && raw['status'] != 'cancelled'
              ? TextButton(onPressed: busy ? null :
                  () => cancelSubscription(raw['id'].toString()),
                  child: const Text('Cancel')) : null,
          ),
    const Divider(),
    const Text('This export contains Identity account records and any configured additions. It does not certify a complete export from every product.'),
    FilledButton(onPressed: busy ? null : exportData, child: const Text('Copy Identity data')),
    const Divider(),
    const Text('Change password'),
    field('Current password', currentPassword, obscured: true),
    field('New password', password, obscured: true, newPassword: true, showStrength: true),
    field('Confirm new password', confirm, obscured: true, newPassword: true),
    FilledButton(onPressed: busy ? null : savePassword, child: const Text('Change password')),
    const Divider(),
    const Text('Delete account (irreversible)'),
    const Text('Enter your CURRENT password and type DELETE into confirmation.'),
    field('Current password', deletePassword, obscured: true),
    field('Type DELETE', deleteConfirmation),
    FilledButton(onPressed: busy ? null : deleteAccount,
      style: FilledButton.styleFrom(backgroundColor: Colors.red),
      child: const Text('Delete my account')),
    const Divider(),
    FilledButton(onPressed: busy ? null : () => perform(() async {
      await supabase.auth.signOut(scope: SignOutScope.local);
      await checkMfa();
    }), child: const Text('Sign out')),
  ]);

  @override
  Widget build(BuildContext context) {
    final signedIn = supabase.auth.currentSession != null;
    return Scaffold(
      appBar: AppBar(title: const Text('TrillionAI Identity')),
      body: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: ListView(padding: const EdgeInsets.all(20), children: [
          if (!signedIn) authForm()
          else if (page == 'reset') Column(children: [
            const Text('Set new password'),
            if (recoveryCompletion?.passwordUpdated != true) ...[
              field('New password', password, obscured: true, newPassword: true, showStrength: true),
              field('Confirm password', confirm, obscured: true, newPassword: true),
            ],
            FilledButton(onPressed: busy || recoveryCompletion == null ? null : savePassword,
              child: Text(recoveryCompletion?.passwordUpdated == true ? 'Retry sign-out' : 'Save password')),
          ])
          else if (needsMfa) mfaForm()
          else if (accountRole == null) Column(children: [
            const Text('Checking verified account access.'),
            TextButton(onPressed: busy ? null : checkMfa, child: const Text('Retry')),
            TextButton(onPressed: busy ? null : () => perform(() async { await supabase.auth.signOut(scope: SignOutScope.local); }), child: const Text('Sign out')),
          ])
          else accountForm(),
          if (busy) const LinearProgressIndicator(),
          IdentityOperationStatus(message: message),
        ]),
      )));
  }

  @override
  void dispose() {
    mfaChecks.invalidate();
    accountOperations.invalidate();
    operationTicket = null;
    changes.cancel();
    passwordlessCode.dispose();
    registrationCodeController.dispose();
    for (final c in [email, entryPassword, entryConfirmation, password, currentPassword, confirm, code, newEmail, deletePassword, deleteConfirmation]) {
      c.dispose();
    }
    super.dispose();
  }
}
