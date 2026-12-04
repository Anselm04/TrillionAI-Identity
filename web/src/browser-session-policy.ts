type PreferenceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type BrowserPolicy =
  | { mode: "shared"; storageKey: string; persistSession: true }
  | { mode: "tab"; storageKey: string; persistSession: true; storage: PreferenceStorage }
  | { mode: "memory"; storageKey: string; persistSession: false };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function modeKey(projectKey: string) { return projectKey + ":session-preference"; }

/** A choice is tab-local, independent of the existing shared provider session. */
export function resolveBrowserSessionPolicy(
  projectKey: string, getStorage: () => PreferenceStorage,
): BrowserPolicy {
  try {
    const storage = getStorage();
    const tab = storage.getItem(modeKey(projectKey));
    if (tab === null) return { mode: "shared", storageKey: projectKey, persistSession: true };
    if (uuid.test(tab)) {
      return { mode: "tab", storageKey: projectKey + ":tab:" + tab, persistSession: true, storage };
    }
  } catch {
    // Do not silently promote a previously tab-local choice into persistence.
  }
  return { mode: "memory", storageKey: projectKey + ":unavailable", persistSession: false };
}

/** Change only the preference. An SDK client uses one storage policy for its lifetime. */
export function setBrowserSessionPreference(
  projectKey: string, storage: PreferenceStorage, keepSignedIn: boolean,
  makeTabId: () => string = () => crypto.randomUUID(),
) {
  if (keepSignedIn) storage.removeItem(modeKey(projectKey));
  else {
    const id = makeTabId();
    if (!uuid.test(id)) throw new Error("Could not create a tab storage policy");
    storage.setItem(modeKey(projectKey), id);
  }
}
