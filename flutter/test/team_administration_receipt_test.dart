import 'package:flutter_test/flutter_test.dart';
import 'package:trillionai_identity/team_administration_receipt.dart';

void main() {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const name = 'Fixture organisation';
  test('team mutation receipts match the confirmed operation', () {
    expect(confirmedTeamMutation(201, 201, '{}'), isTrue);
    expect(confirmedTeamMutation(201, 200, '{}'), isFalse);
    expect(confirmedTeamMutation(204, 204, ''), isTrue);
    expect(confirmedTeamMutation(204, 204, '{}'), isFalse);
    expect(
      confirmedTeamCreation({
        'organisation': {'id': id, 'name': name},
        'role': 'owner',
      }, name),
      isTrue,
    );
    expect(
      confirmedTeamCreation({
        'organisation': {'id': id, 'name': 'Other'},
        'role': 'owner',
      }, name),
      isFalse,
    );
  });
  test('member pages require a strict projection and forward cursor', () {
    const row = {
      'user_id': id,
      'role': 'staff',
      'status': 'active',
      'created_at': '2026-12-05T00:00:00Z',
    };
    expect(
      readTeamMembers({
        'members': [row],
        'next_cursor': null,
      }, null)?.members.length,
      1,
    );
    expect(
      readTeamMembers({
        'members': [row],
        'next_cursor': null,
      }, id),
      isNull,
    );
    expect(
      readTeamMembers({
        'members': [row],
        'next_cursor': id,
      }, null),
      isNull,
    );
    const org = {'id': id, 'name': name, 'role': 'owner'};
    expect(
      readTeamOrganisations({
        'organisations': [org, org],
      }),
      isNull,
    );
  });
}
