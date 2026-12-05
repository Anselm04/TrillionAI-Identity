import { describe, expect, it } from "vitest";
import { privilegedNetworkPolicy } from "./privileged-network.js";

describe("optional privileged route network policy",()=>{
  it("accepts only the configured address family and normalized mapped clients",()=>{
    const allow=privilegedNetworkPolicy("192.0.2.0/24, 2001:db8:1::/48")!;
    for(const ip of ["192.0.2.4","::ffff:192.0.2.4","::ffff:c000:204","2001:db8:1::4"])expect(allow(ip)).toBe(true);
    for(const ip of [undefined,"","127.0.0.1","198.51.100.4","::ffff:c633:6404","2001:db8:2::4","fe80::1%eth0"])expect(allow(ip)).toBe(false);
    expect(privilegedNetworkPolicy("::/1")!("192.0.2.4")).toBe(false);
    expect(privilegedNetworkPolicy("::/1")!("::ffff:192.0.2.4")).toBe(false);
  });
  it("is off by default and rejects blanket, ambiguous and malformed input",()=>{
    expect(privilegedNetworkPolicy("")).toBeNull();
    for(const value of ["0.0.0.0/0","::/0","192.0.2.1","192.0.2.1/33","::ffff:c000:204/120",
      "192.0.2.0/24,","fe80::1%eth0/64","192.0.2.1/8.0","192.0.2.0/24/32"]) {
      expect(()=>privilegedNetworkPolicy(value)).toThrow(/explicit IPv4 or IPv6 CIDRs/);
    }
  });
});
