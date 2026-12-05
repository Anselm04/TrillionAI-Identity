import {readOptionalEmailPreference} from "./communication-preference.ts";

function object(value:unknown): value is Record<string,unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A client-side output guard only; the API still authorizes all data access.
export function receivedOwnAccountExport(value: unknown, expectedId: string): value is Record<string,unknown> {
  if (!object(value) || !object(value.account) || value.account.id !== expectedId ||
      !object(value.profile) || readOptionalEmailPreference(value.communication_preferences) === null ||
      !Array.isArray(value.policy_receipts) || !Array.isArray(value.memberships) ||
      !object(value.app) || !object(value.export_scope)) return false;
  const scope = value.export_scope;
  return scope.account_records === "identity" && scope.product_coverage === "not_verified" &&
    (scope.additional_records === "from_configured_adapter" || scope.additional_records === "not_configured");
}
