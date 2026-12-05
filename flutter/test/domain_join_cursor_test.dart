import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/domain_join_page.dart';

void main() {
  test('private review results advance beyond the requested cursor', () {
    const first = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001';
    const second = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002';
    const a = {
      'request_id': first,
      'email': 'fixture@example.invalid',
      'requested_at': '2026-12-05T08:30:00Z',
    };
    const b = {
      'request_id': second,
      'email': 'fixture@example.invalid',
      'requested_at': '2026-12-05T08:31:00Z',
    };
    expect(
      validatedDomainJoinPage({
        'requests': [b],
        'next': null,
      }, after: first)?.requests.length,
      1,
    );
    expect(
      validatedDomainJoinPage({
        'requests': [a],
        'next': null,
      }, after: first),
      isNull,
    );
    expect(
      validatedDomainJoinPage({
        'requests': [b, a],
        'next': null,
      }),
      isNull,
    );
  });
}
