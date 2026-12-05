import { createHmac } from "node:crypto";
import type { RateDecision } from "./shared-rate.js";

const event = "identity.repeated_password_denials";
const threshold = 5;
const rollingCapacity = 20; // identity_rate_rolling_hit

export function passwordDenialSignalKey(secret: string, source: string): string {
  if (secret.length < 32 || !source || source.length > 128) throw Error("invalid_login_signal_source");
  return createHmac("sha256", secret).update(JSON.stringify(["identity:password-denial-signal:v1", source])).digest("hex");
}

/** Operational signal only. Never use this for authorization or lockout. */
export function createPasswordDenialSignal(
  check: (key: string) => Promise<RateDecision | null>,
  emit: (name: string) => void,
) {
  return async (
    secret: string, source: string, error: { status?: number; code?: string } | null,
  ): Promise<void> => {
    // Provider CAPTCHA failures, throttling, other outcomes and transport errors
    // are not observations of rejected password credentials.
    if (error?.status !== 400 || error.code !== "invalid_credentials") return;
    try {
      const decision = await check(passwordDenialSignalKey(secret, source));
      if (decision?.allowed && decision.remaining === rollingCapacity - threshold) emit(event);
    } catch {
      // Operational evidence is best-effort and cannot affect the request.
    }
  };
}
