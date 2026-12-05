const developmentDefault = "http://localhost:3000";
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const invalidCharacters = /[\s\\]/;

export function resolveBrowserIdentityApiOrigin(
  configured: string | undefined, development: boolean,
): string {
  const raw = configured ?? (development ? developmentDefault : "");
  if (!/^https?:\/\/[^/]/i.test(raw) || invalidCharacters.test(raw) ||
      raw.split("/")[2]?.includes("@") || /[?#]/.test(raw)) {
    throw new Error("Identity API requires a valid origin");
  }
  const base = new URL(raw);
  if (!base.hostname || base.pathname !== "/" || base.username || base.password ||
      (base.protocol !== "https:" &&
       !(development && base.protocol === "http:" && loopback.has(base.hostname)))) {
    throw new Error("Identity API requires HTTPS outside local development");
  }
  return base.origin;
}

export function resolveBrowserIdentityApiTarget(origin: string, path: string): URL {
  if (!/^\/(?![\/\\])/.test(path) || path.includes("#") || invalidCharacters.test(path)) {
    throw new Error("Invalid Identity API path");
  }
  const target = new URL(path, origin);
  if (target.origin !== origin) throw new Error("Cross-origin Identity API path");
  return target;
}
