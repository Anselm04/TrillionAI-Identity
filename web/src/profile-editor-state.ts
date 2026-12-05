export const profileNameLimit = 80;

export function savedProfileName(response: unknown): string | null {
  if (typeof response !== "object" || response === null || !("display_name" in response)) return null;
  const name = response.display_name;
  return typeof name === "string" && name.length <= profileNameLimit ? name : null;
}

export function confirmedProfileName(status: number | undefined, response: unknown): string | null {
  return status === 200 ? savedProfileName(response) : null;
}

export function pendingProfileName(saved: string | null, draft: string): string | undefined {
  const next = draft.trim();
  return saved === null || next === saved || next.length > profileNameLimit ? undefined : next;
}
