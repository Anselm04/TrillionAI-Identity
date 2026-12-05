/** Bound the view's wait. The provider SDK read is not cancelled or retried. */
export function observeConnectedAccounts<T>(
  load: () => Promise<T>,
  settle: (result: { accounts: T } | "unavailable") => void,
  deadlineMs = 8_000,
): () => void {
  let active = true;
  const finish = (result: { accounts: T } | "unavailable") => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    settle(result);
  };
  const timer = setTimeout(() => finish("unavailable"), deadlineMs);
  void Promise.resolve().then(async () => {
    if (!active) return;
    try {
      finish({ accounts: await load() });
    } catch {
      finish("unavailable");
    }
  });
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
