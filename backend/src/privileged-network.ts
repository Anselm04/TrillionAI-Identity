import { BlockList, isIP } from "node:net";

const mapped = new BlockList();
mapped.addSubnet("::ffff:0:0", 96, "ipv6");

function addressType(value: string): "ipv4" | "ipv6" | null {
  if (value.includes("%")) return null;
  const version = isIP(value);
  return version === 4 ? "ipv4" : version === 6 ? "ipv6" : null;
}

/** Optional source-network policy; never infers a source from HTTP headers. */
export function privilegedNetworkPolicy(input: string): ((source?: string) => boolean) | null {
  if (!input.trim()) return null;
  const invalid = (): never => { throw Error("Use explicit IPv4 or IPv6 CIDRs for privileged networks."); };
  if (input.length > 4096) return invalid();
  const entries = input.split(",");
  if (entries.length > 64) return invalid();
  const ipv4 = new BlockList(), ipv6 = new BlockList();
  for (const entry of entries) {
    const [value, prefix, extra] = entry.trim().split("/");
    const type = value ? addressType(value) : null;
    if (!value || !prefix || extra !== undefined || !type ||
      !/^[1-9]\d{0,2}$/.test(prefix) || Number(prefix) > (type === "ipv4" ? 32 : 128) ||
      (type === "ipv6" && mapped.check(value, "ipv6"))) return invalid();
    (type === "ipv4" ? ipv4 : ipv6).addSubnet(value, Number(prefix), type);
  }
  return source => {
    if (!source || source.length > 128) return false;
    const type = addressType(source);
    if (!type) return false;
    if (type === "ipv4" || mapped.check(source, "ipv6")) return ipv4.check(source, type);
    return ipv6.check(source, type);
  };
}
