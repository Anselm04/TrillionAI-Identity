function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A completed history read is HTTP 200 and contains only the date projection. */
export function confirmedRecordedPasswordSignIns(status: number | undefined, value: unknown): string[] | null {
  if (status !== 200 || !record(value) || Object.keys(value).length !== 3 ||
      value.source !== "identity_api_password" || value.days !== 30 ||
      !Array.isArray(value.entries) || value.entries.length > 25) return null;
  const dates: string[] = [];
  for (const entry of value.entries as unknown[]) {
    if (!record(entry) || Object.keys(entry).length !== 1 ||
        typeof entry.signed_in_at !== "string" || !Number.isFinite(Date.parse(entry.signed_in_at))) return null;
    dates.push(entry.signed_in_at);
  }
  return dates;
}
