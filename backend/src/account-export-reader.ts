type ExportWork = (signal: AbortSignal) => Promise<Record<string, unknown>>;
function serializedObject(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || !value || Array.isArray(value)) return null;
  // Prepare the optional payload before recording export success. Avoid
  // discovering a cyclic or otherwise unserializable response during send.
  const decoded: unknown = JSON.parse(JSON.stringify(value));
  return typeof decoded === "object" && decoded !== null && !Array.isArray(decoded)
    ? decoded as Record<string, unknown> : null;
}

export function createAccountExportReader(timeoutMs = 4_000, maxActive = 8) {
  let active = 0;
  return async (read: ExportWork): Promise<Record<string, unknown> | null> => {
    if (active >= maxActive) return null;
    active++;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<null>(resolve => {
      timer = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, timeoutMs);
    });
    const pending = Promise.resolve()
      .then(() => read(controller.signal))
      .then(data => controller.signal.aborted ? null : serializedObject(data))
      .catch(() => null)
      .finally(() => {
        clearTimeout(timer);
        // A callback ignoring abort still owns its slot until it settles.
        active--;
      });
    return Promise.race([deadline, pending]);
  };
}
