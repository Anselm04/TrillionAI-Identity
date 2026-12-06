#!/usr/bin/env bash
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 -f scripts/test-recovery-bootstrap.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000001_identity_mfa_recovery_intake.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000002_identity_mfa_recovery_reviews.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000003_identity_mfa_recovery_rejections.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-recovery-legacy-seed.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000004_identity_mfa_recovery_case_versions.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-recovery-versioned.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261120000002_identity_session_inventory.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000005_identity_session_inventory_hardening.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-session-inventory.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261123000006_identity_session_revoke_atomic_audit.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-session-atomic-audit.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261204000004_identity_recorded_password_signins.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-recorded-password-signins.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261205000001_identity_communication_preferences.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-communication-preferences.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261205000002_identity_policy_receipts.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261205000003_identity_policy_receipt_status.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261205000004_identity_policy_receipt_export.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-policy-receipts.sql

# Invitation qualification uses the existing disposable CI database.
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261113000001_identity_organisations.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261120000001_identity_tenant_billing_lifecycle.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261128000001_identity_invitation_audit.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-invitation-atomic-audit.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120019_identity_scoped_organisation_detail.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-organisation-detail.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120020_identity_private_organisation_page.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-private-organisation-page.sql

# F-08: reproduce installation-order differences in separate disposable databases.
bash scripts/qualify-stripe-fk-histories.sh

# Gate 4 shared counter primitive (disposable database only).
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261128000003_identity_rate_windows.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-rate-windows.sql

bash scripts/qualify-rate-concurrency.sh

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261128000004_identity_rate_rolling.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-rate-rolling.sql
bash scripts/qualify-rate-rolling-concurrency.sh

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261120000003_identity_developer_client_registry.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000001_identity_managed_oauth.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-managed-oauth.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000002_identity_product_erasure_barrier.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-product-erasure-barrier.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000003_identity_recovery_approval.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000006_identity_recovery_reset_preview.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-mfa-recovery-approval.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000004_identity_product_account_mapping.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-product-account-mapping.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000005_identity_signup_domain_policy.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-signup-domain-policy.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261130000007_identity_recovery_reset.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-mfa-recovery-reset.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261202000001_identity_owner_customer_session_revocation.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-customer-session-revocation.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261202000002_identity_owner_password_recovery.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-password-recovery.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261203000001_identity_owner_recovery_ceremony.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-recovery-ceremony.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261205120000_identity_owner_recovery_lifecycle.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-recovery-lifecycle.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120000_identity_owner_factor_replacement.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120006_identity_owner_replacement_status.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-factor-replacement.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120001_identity_owner_customer_lookup.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-customer-lookup.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120002_identity_signup_admission.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-signup-admission.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120003_identity_signup_waitlist.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-signup-waitlist.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120004_identity_signup_waitlist_owner_page.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-signup-waitlist-owner-page.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120005_identity_waitlist_decisions.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-signup-waitlist-decisions.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120010_identity_expired_signup_admission_cleanup.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-expired-signup-admission-cleanup.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120007_identity_owner_customer_suspension.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-owner-customer-suspension.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120008_identity_erasure_operator_boundary.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-erasure-operator-boundary.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120009_identity_product_mapping_operator_boundary.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-product-mapping-operator-boundary.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261203000002_identity_audit_capture.sql
bash scripts/qualify-audit-capture.sh

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261203000003_identity_confirm_session_revocation.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-confirm-session-revocation.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120021_identity_password_risk_policy.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-password-risk-policy.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120022_identity_customer_username.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-customer-username.sql
psql -X -v ON_ERROR_STOP=1 -c 'alter table auth.sessions add column refreshed_at timestamp without time zone'
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120023_identity_account_eligibility.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-account-eligibility.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120024_identity_customer_account_pause.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-customer-account-pause.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120025_identity_transient_retention.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-transient-retention.sql
psql -X -v ON_ERROR_STOP=1 -c 'create table auth.audit_log_entries (payload json not null)'
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120026_identity_enterprise_password_expiry.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-enterprise-password-expiry.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120027_identity_trusted_devices.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-trusted-devices.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120028_identity_credential_breach_evidence.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-credential-breach-evidence.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120029_identity_customer_recovery_contact.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-customer-recovery-contact.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120030_identity_migration_signup_admissions.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-migration-signup-admissions.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120031_identity_breach_response_policy.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-breach-response-policy.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120032_identity_guardian_revocation.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-guardian-revocation.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120033_identity_bound_eligibility_retention.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-bound-eligibility-retention.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120034_identity_child_product_access.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-child-product-access.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120035_identity_admin_erasure_approval.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-admin-erasure-approval.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120036_identity_admin_erasure_freeze.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120037_identity_admin_erasure_prepare.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-admin-erasure-freeze.sql

psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261206120038_identity_admin_erasure_execution_reservation.sql
psql -X -v ON_ERROR_STOP=1 -f scripts/test-admin-erasure-execution-reservation.sql
