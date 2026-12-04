/** Canonicalize the provider before creating a browser auth client. */
export function browserAuthProjectConfig(input: string, development: boolean) {
  const invalid = (): never => {
    throw new Error("Identity public auth requires a valid provider URL");
  };
  if (!/^https?:\/\/[^/]/i.test(input) || /[\s?#\\]/.test(input) ||
      input.split("/")[2]?.includes("@")) return invalid();
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return invalid();
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url.hostname || url.username || url.password || (url.protocol !== "https:" && !(development && loopback))) {
    return invalid();
  }
  const providerUrl = url.href.replace(/\/+$/, "");
  // Keep the existing provider-defined key for ordinary hosted Supabase
  // projects. For a custom host or gateway, use the full normalized URL.
  const hosted = /^([a-z0-9-]+)\.supabase\.co$/.exec(url.hostname);
  const standardProject = hosted && url.protocol === "https:" &&
    !url.port && url.pathname === "/";
  const storageKey = standardProject ? `sb-${hosted[1]}-auth-token` :
    `trillionai.identity.web.v1.${encodeURIComponent(providerUrl)}`;
  return { providerUrl, storageKey };
}
