import type { SupabaseClient } from "@supabase/supabase-js";
import { sameClientSession, type ClientSessionSnapshot } from "./session-continuity.ts";

type InventoryAuth = Pick<SupabaseClient["auth"], "getSession" | "passkey">;
export type PasskeyRow = { id: string; name: string | null; createdAt: string | null };
type Outcome =
  | { status: "loaded" | "removed"; rows: PasskeyRow[] }
  | { status: "changed" | "unavailable" | "unconfirmed" };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function createPasskeyInventory(auth: InventoryAuth, expected: ClientSessionSnapshot) {
  async function isBound() {
    const result = await auth.getSession();
    return !result.error && sameClientSession(expected, result.data.session);
  }

  async function read(current: () => boolean): Promise<Outcome> {
    try {
      if (!current() || !await isBound() || !current()) return { status: "changed" };
      const result = await auth.passkey.list();
      if (!current() || !await isBound() || !current()) return { status: "changed" };
      if (result.error || !Array.isArray(result.data)) return { status: "unavailable" };
      const ids = new Set<string>();
      const rows: PasskeyRow[] = [];
      for (const row of result.data) {
        if (!row || typeof row.id !== "string" || !uuid.test(row.id) || ids.has(row.id)) return { status: "unavailable" };
        ids.add(row.id);
        rows.push({
          id: row.id,
          name: typeof row.friendly_name === "string" ? row.friendly_name.trim().slice(0, 120) || null : null,
          createdAt: typeof row.created_at === "string" && Number.isFinite(Date.parse(row.created_at)) ? row.created_at : null,
        });
      }
      return { status: "loaded", rows };
    } catch { return { status: current() ? "unavailable" : "changed" }; }
  }

  return {
    read,
    async remove(id: string, current: () => boolean): Promise<Outcome> {
      try {
        const prior = await read(current);
        if (prior.status === "changed") return prior;
        if (prior.status !== "loaded" || !prior.rows.some(row => row.id === id)) return { status: "unavailable" };
        if (!current() || !await isBound() || !current()) return { status: "changed" };
        const deletion = await auth.passkey.delete({ passkeyId: id });
        if (!current() || !await isBound() || !current()) return { status: "changed" };
        if (deletion.error) return { status: "unavailable" };
        const after = await read(current);
        if (after.status === "changed") return after;
        if (after.status !== "loaded" || after.rows.some(row => row.id === id)) return { status: "unconfirmed" };
        return { status: "removed", rows: after.rows };
      } catch { return { status: current() ? "unconfirmed" : "changed" }; }
    },
  };
}
