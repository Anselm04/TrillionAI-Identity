import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/developer_client_receipt.dart';

void main() {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const name = 'Synthetic app';
  const urls = ['https://example.invalid/auth/callback'];
  const receipt = {
    'id': id,
    'name': name,
    'client_type': 'public',
    'redirect_uris': urls,
  };
  test(
    'registration and revoke require the exact status and posted fields',
    () {
      expect(developerMutationReceiptConfirmed(201, 201, '{}'), isTrue);
      expect(developerMutationReceiptConfirmed(201, 200, '{}'), isFalse);
      expect(developerMutationReceiptConfirmed(204, 204, ''), isTrue);
      expect(developerMutationReceiptConfirmed(204, 200, '{}'), isFalse);
      expect(developerMutationReceiptConfirmed(204, 204, '{}'), isFalse);
      expect(registeredDeveloperClient(receipt, name, 'public', urls), isTrue);
      expect(
        registeredDeveloperClient(
          {...receipt, 'client_type': 'confidential'},
          name,
          'public',
          urls,
        ),
        isFalse,
      );
      expect(
        registeredDeveloperClient(
          {...receipt, 'redirect_uris': []},
          name,
          'public',
          urls,
        ),
        isFalse,
      );
    },
  );
  test('registry page rejects ambiguous roles, callbacks and continuation', () {
    const row = {
      ...receipt,
      'created_at': '2026-12-01T00:00:00Z',
      'revoked_at': null,
    };
    expect(
      readDeveloperClients({
        'clients': [row],
        'next_cursor': null,
      }, null)?.clients.length,
      1,
    );
    expect(
      readDeveloperClients({
        'clients': [row, row],
        'next_cursor': null,
      }, null),
      isNull,
    );
    expect(
      readDeveloperClients({
        'clients': [row],
        'next_cursor': id,
      }, null),
      isNull,
    );
    expect(
      readDeveloperClients({
        'clients': [row],
        'next_cursor': null,
      }, id),
      isNull,
    );
    expect(
      readDeveloperOrganisations({
        'organisations': [
          {'id': id, 'name': 'Test', 'role': 'customer'},
        ],
      }),
      isEmpty,
    );
  });
}
