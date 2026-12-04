type AuthEventListener<Event extends string, Session> =
  (event: Event, session: Session | null) => void;

/** The provider emits an initial snapshot as well as newer session events.
 * Accept a bootstrap snapshot only before the first accepted event. */
export function observeBrowserSession<Event extends string, Session>(
  subscribe: (listener: AuthEventListener<Event, Session>) => () => void,
  apply: AuthEventListener<Event, Session>,
): () => void {
  let active = true;
  let hasEvent = false;
  const unsubscribe = subscribe((event, session) => {
    if (!active || (hasEvent && event === "INITIAL_SESSION")) return;
    hasEvent = true;
    apply(event, session);
  });
  return () => {
    if (!active) return;
    active = false;
    unsubscribe();
  };
}
