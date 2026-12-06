import { createHash } from "node:crypto";

export const maximumSignupDenylistBytes = 2_000_000;
const maximumDomains = 50_000;
// Same lowercase ASCII DNS label boundary as identity_signup_domains.
const exactDomain =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function validateSignupDenylist(bytes: Uint8Array, approvedDigest: string) {
  if (bytes.byteLength === 0 || bytes.byteLength > maximumSignupDenylistBytes ||
      !/^[a-f0-9]{64}$/.test(approvedDigest)) throw Error("Invalid denylist evidence.");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== approvedDigest) throw Error("The denylist differs from the approved snapshot.");
  // Enforce ASCII rather than silently decoding Unicode, BOM, or invalid bytes.
  if (bytes.some(value => value > 0x7f)) throw Error("Expected ASCII.");
  const text = Buffer.from(bytes).toString("ascii");
  if (!text.endsWith("\n")) throw Error("Expected newline-terminated domains.");
  const domains = text.slice(0, -1).split("\n");
  if (domains.length > maximumDomains) throw Error("Too many domains.");
  let previous = "";
  for (const domain of domains) {
    if (domain.length > 253 || !exactDomain.test(domain) || domain <= previous) {
      throw Error("Expected unique, sorted exact lowercase domains.");
    }
    previous = domain;
  }
  return { domainCount: domains.length, sha256 };
}
