/// Extra output guard, not an authorization or product-completeness check.
bool receivedOwnAccountExport(Map<String, dynamic> data, String expectedId) {
  final account = data['account'];
  final preferences = data['communication_preferences'];
  final scope = data['export_scope'];
  return account is Map<String, dynamic> &&
      account['id'] == expectedId &&
      data['profile'] is Map<String, dynamic> &&
      preferences is Map<String, dynamic> &&
      preferences['optional_email_updates'] is bool &&
      data['policy_receipts'] is List &&
      data['memberships'] is List &&
      data['app'] is Map<String, dynamic> &&
      scope is Map<String, dynamic> &&
      scope['account_records'] == 'identity' &&
      scope['product_coverage'] == 'not_verified' &&
      (scope['additional_records'] == 'from_configured_adapter' ||
          scope['additional_records'] == 'not_configured');
}
