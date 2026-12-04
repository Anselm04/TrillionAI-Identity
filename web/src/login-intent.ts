import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Kind = "password" | "email-code" | "passkey" | "signup" | "email-link" | "session-preference";
type Ticket = { kind: Kind; abort: AbortController };

/** Serialize session-changing forms at this mounted sign-in surface. */
export function createLoginIntentGate() {
  let active: Ticket | null = null;
  return {
    begin(kind: Kind) {
      if (active) return null;
      active = { kind, abort: new AbortController() };
      return active;
    },
    finish(ticket: Ticket) {
      if (active !== ticket) return false;
      active = null;
      return true;
    },
    cancelPasskey() { if (active?.kind === "passkey") active.abort.abort(); },
  };
}

export function useLoginIntentProvider() {
  const gate = useRef(createLoginIntentGate());
  const [active, setActive] = useState<Kind | null>(null);
  useEffect(() => () => gate.current.cancelPasskey(), []);
  return {
    active,
    cancelPasskey: useCallback(() => gate.current.cancelPasskey(), []),
    async run(kind: Kind, operation: (signal: AbortSignal) => Promise<void>) {
      const ticket = gate.current.begin(kind);
      if (!ticket) return;
      setActive(kind);
      try { await operation(ticket.abort.signal); }
      finally { if (gate.current.finish(ticket)) setActive(null); }
    },
  };
}

export const LoginIntentContext = createContext<ReturnType<typeof useLoginIntentProvider> | null>(null);
export const useLoginIntent = () => useContext(LoginIntentContext);
