import { sameClientSession, type ClientSessionSnapshot } from "./session-continuity.ts";

export type IdentityPolicyKind = "terms" | "privacy_notice";
type PolicyDocument = {
  kind: IdentityPolicyKind;
  version: string;
  document_sha256: string;
  recorded_at: string | null;
};

type IdentityPolicyRequest = (
  method: "GET" | "POST",
  body: Record<string, string> | undefined,
  expectedSession: ClientSessionSnapshot,
) => Promise<unknown>;

type Options = {
  expectedSession: ClientSessionSnapshot;
  currentSession: () => Promise<ClientSessionSnapshot | null>;
  request: IdentityPolicyRequest;
  /** Read the exact approved document from the host's trusted publication. */
  loadDocument: (kind: IdentityPolicyKind, version: string) => Promise<ArrayBuffer>;
};

const versionPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const maximumDocumentBytes = 1024 * 1024;

function isDocument(value: unknown): value is PolicyDocument {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PolicyDocument>;
  return Object.keys(item).length === 4 && ["kind", "version", "document_sha256", "recorded_at"].every(key => Object.hasOwn(item, key)) &&
    (item.kind === "terms" || item.kind === "privacy_notice") &&
    typeof item.version === "string" && versionPattern.test(item.version) &&
    typeof item.document_sha256 === "string" && digestPattern.test(item.document_sha256) &&
    (item.recorded_at === null || (typeof item.recorded_at === "string" && Number.isFinite(Date.parse(item.recorded_at))));
}

/** Bind a product's explicit policy acknowledgement to its verified session and publication. */
export function createIdentityPolicyReceipts({ expectedSession, currentSession, request, loadDocument }: Options) {
  async function requireSession() {
    if (!sameClientSession(expectedSession, await currentSession())) {
      throw Error("The authentication session changed.");
    }
  }

  async function send(method: "GET" | "POST", fields?: Record<string, string>) {
    await requireSession();
    const result = await request(method, fields, expectedSession);
    await requireSession();
    return result;
  }

  async function current(): Promise<readonly PolicyDocument[]> {
    const result = await send("GET");
    const documents = result && typeof result === "object" && "documents" in result ? result.documents : null;
    if (!Array.isArray(documents) || documents.length > 2 || !documents.every(isDocument) ||
        new Set(documents.map(item => item.kind)).size !== documents.length) {
      throw Error("The current policy could not be verified.");
    }
    return documents;
  }

  return {
    current,
    async prepare(kind: IdentityPolicyKind) {
      const document = (await current()).find(item => item.kind === kind);
      if (!document) throw Error("No current policy is available.");
      const { version, document_sha256 } = document;
      const source = await loadDocument(kind, version);
      if (!(source instanceof ArrayBuffer) || source.byteLength === 0 ||
          source.byteLength > maximumDocumentBytes) {
        throw Error("The approved policy document is unavailable.");
      }
      const exact = source.slice(0);
      const digest = await crypto.subtle.digest("SHA-256", exact);
      const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      if (hex !== document_sha256) throw Error("The policy document does not match the approved version.");
      const content = new TextDecoder("utf-8", { fatal: true }).decode(exact);
      await requireSession();

      return {
        kind, version, content, recordedAt: document.recorded_at,
        /** Call only in response to the user's explicit decision after presentation. */
        async record(): Promise<string> {
          const action = kind === "terms" ? "accept_terms" : "acknowledge_privacy_notice";
          const result = await send("POST", { kind, version, document_sha256, action });
          if (!isDocument(result) || result.kind !== kind || result.version !== version ||
              result.document_sha256 !== document_sha256 || !result.recorded_at) {
            throw Error("Policy acknowledgement could not be confirmed.");
          }
          return result.recorded_at;
        },
      };
    },
  };
}
