import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:trillionai_identity/native_auth_storage.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  var store = <String, String>{};
  var calls = <MethodCall>[];
  String? unavailableMethod;
  var ignoreDelete = false;
  Completer<void>? writeGate;

  setUp(() {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    store = {};
    calls = [];
    unavailableMethod = null;
    ignoreDelete = false;
    writeGate = null;
    SharedPreferences.setMockInitialValues({
      'sb-project-auth-token': 'old session',
      'supabase.auth.token-code-verifier': 'old verifier',
      'unrelated.preference': 'keep',
    });
    messenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      if (call.method == unavailableMethod) {
        throw PlatformException(code: 'storage_error', message: 'private platform detail');
      }
      final key = call.arguments['key'] as String;
      switch (call.method) {
        case 'read':
          return store[key];
        case 'write':
          await writeGate?.future;
          store[key] = call.arguments['value'] as String;
          return null;
        case 'delete':
          if (!ignoreDelete) store.remove(key);
          return null;
        default:
          throw StateError('Unexpected mock storage method');
      }
    });
  });

  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    messenger.setMockMethodCallHandler(channel, null);
  });

  test('native Android uses separated protected session and PKCE keys', () async {
    final options = await identityFlutterAuthOptions('https://project.example');
    final session = options.localStorage!;
    final pkce = options.pkceAsyncStorage!;
    expect(await session.hasAccessToken(), isFalse);
    await session.persistSession('synthetic session');
    await pkce.setItem(key: 'provider-key', value: 'synthetic verifier');
    expect(await session.accessToken(), 'synthetic session');
    expect(await pkce.getItem(key: 'provider-key'), 'synthetic verifier');
    expect(store.keys, hasLength(2));
    expect(calls.first.arguments['options']['resetOnError'], 'false');
    expect(calls.first.arguments['options']['storageNamespace'], 'trillionai.identity.v1');

    final other = await identityFlutterAuthOptions('https://another.example');
    expect(await other.localStorage!.hasAccessToken(), isFalse);
    expect(await other.pkceAsyncStorage!.getItem(key: 'provider-key'), isNull);
    await session.removePersistedSession();
    await pkce.removeItem(key: 'provider-key');
    expect(store, isEmpty);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('sb-project-auth-token'), isNull);
    expect(prefs.getString('supabase.auth.token-code-verifier'), isNull);
    expect(prefs.getString('unrelated.preference'), 'keep');
    expect(calls.where((call) => call.method == 'write').map((call) => call.arguments['value']),
        isNot(contains('old session')));
  });

  test('native process-only mode drops the prior project session and keeps PKCE protected', () async {
    final prior = await identityFlutterAuthOptions('https://project.example');
    final other = await identityFlutterAuthOptions('https://another.example');
    await prior.localStorage!.persistSession('previous remembered session');
    await other.localStorage!.persistSession('separate project session');
    final option = await identityFlutterAuthOptions('https://project.example', rememberSession: false);
    expect(await option.localStorage!.accessToken(), isNull);
    expect(await prior.localStorage!.accessToken(), isNull);
    expect(await other.localStorage!.accessToken(), 'separate project session');
    final persistentWrites = calls.where((call) => call.method == 'write').length;
    await option.localStorage!.persistSession('process-only session');
    expect(await option.localStorage!.hasAccessToken(), isFalse);
    expect(calls.where((call) => call.method == 'write').length, persistentWrites);
    await option.pkceAsyncStorage!.setItem(key: 'provider-key', value: 'native callback verifier');
    expect(await option.pkceAsyncStorage!.getItem(key: 'provider-key'), 'native callback verifier');
  });

  test('native process-only mode fails if prior session removal cannot be verified', () async {
    final prior = await identityFlutterAuthOptions('https://project.example');
    await prior.localStorage!.persistSession('previous remembered session');
    unavailableMethod = 'delete';
    await expectLater(
      identityFlutterAuthOptions('https://project.example', rememberSession: false),
      throwsA(isA<IdentityCredentialStorageUnavailable>()),
    );
    unavailableMethod = null;
    ignoreDelete = true;
    await expectLater(
      identityFlutterAuthOptions('https://project.example', rememberSession: false),
      throwsA(isA<IdentityCredentialStorageUnavailable>()),
    );
  });

  test('iOS requests unlocked, device-only and non-synchronizing storage', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    final options = await identityFlutterAuthOptions('https://project.example');
    await options.localStorage!.persistSession('synthetic session');
    final policy = calls.last.arguments['options'] as Map;
    expect(policy['accessibility'], 'unlocked_this_device');
    expect(policy['synchronizable'], 'false');
  });

  test('unavailable native storage does not restore preferences or leak details', () async {
    unavailableMethod = 'read';
    await expectLater(
      identityFlutterAuthOptions('https://project.example'),
      throwsA(isA<IdentityCredentialStorageUnavailable>()
        .having((error) => error.toString(), 'message', isNot(contains('private platform detail')))),
    );
    expect(calls.map((call) => call.method), ['read']);
  });

  test('a delayed session write is ordered before a queued sign-out removal', () async {
    final option = await identityFlutterAuthOptions('https://project.example');
    final session = option.localStorage!;
    writeGate = Completer<void>();
    final pending = session.persistSession('synthetic session');
    final removal = session.removePersistedSession();
    await Future<void>.delayed(Duration.zero);
    expect(calls.where((call) => call.method == 'delete'), isEmpty);
    writeGate!.complete();
    await Future.wait([pending, removal]);
    expect(await session.hasAccessToken(), isFalse);
  });

  test('desktop leaves the existing Supabase options unchanged', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.linux;
    final option = await identityFlutterAuthOptions('https://project.example');
    expect(option.localStorage, isNull);
    expect(option.pkceAsyncStorage, isNull);
    expect(calls, isEmpty);
  });
}
