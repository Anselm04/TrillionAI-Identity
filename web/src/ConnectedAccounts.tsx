import { useEffect, useState } from "react";
import type { ConnectedAccountProvider } from "./identity-auth-client";

const labels: Record<ConnectedAccountProvider, string> = {
  email: "Email", phone: "Phone", google: "Google", apple: "Apple",
  facebook: "Facebook", other: "Other provider",
};
type Result = { accounts: ConnectedAccountProvider[] } | "unavailable" | null;

export function ConnectedAccounts({ load }: { load: () => Promise<ConnectedAccountProvider[]> }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result>(null);
  useEffect(() => {
    let live = true;
    void load().then(
      accounts => { if (live) setResult({ accounts }); },
      () => { if (live) setResult("unavailable"); },
    );
    return () => { live = false; };
  }, [load, revision]);
  return <section>
    <h2>Connected accounts</h2>
    {result === null ? <p role="status">Checking connected accounts.</p> :
      result === "unavailable" ? <p role="status">Connected account information is unavailable.</p> :
      result.accounts.length ? <ul>{result.accounts.map(provider => <li key={provider}>{labels[provider]}</li>)}</ul> :
      <p>No connections reported by the authentication provider.</p>}
    <button className="secondary" disabled={result === null} onClick={() => {
      setResult(null);
      setRevision(value => value + 1);
    }}>{result === "unavailable" ? "Retry" : "Refresh connected accounts"}</button>
  </section>;
}
