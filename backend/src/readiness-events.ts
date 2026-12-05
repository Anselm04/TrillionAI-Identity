export type ReadinessEvent = "identity_readiness_unavailable" | "identity_readiness_restored";

/** Two distinct matching probes confirm a transition. An initially healthy
 * instance remains quiet, and a failed logger cannot affect readiness. */
export function createReadinessTransitions(report:(event:ReadinessEvent)=>void) {
  let state:boolean|null=null;
  let candidate:boolean|null=null;
  return (ready:boolean) => {
    if (state===ready || (state===null && ready && candidate===null)) {
      state=ready;
      candidate=null;
      return;
    }
    if (candidate!==ready) { candidate=ready; return; }
    const previous=state;
    state=ready;
    candidate=null;
    if (ready && previous!==false) return;
    try { report(ready ? "identity_readiness_restored" : "identity_readiness_unavailable"); }
    catch { /* local logging is not an availability dependency */ }
  };
}
