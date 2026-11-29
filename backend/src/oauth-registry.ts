import type { PublicOAuthMetadata } from "./oauth-provider.js";
import { OAuthProviderError } from "./oauth-provider.js";

// A durable reservation must precede every non-idempotent provider mutation.
// A failed or ambiguous response never becomes permission to create again.
export type OAuthOperation = Readonly<{
  id:string; metadata:PublicOAuthMetadata; providerClientId?:string;
}>;
export interface OAuthRegistryStore {
  reserveRegistration(actor:string,org:string,metadata:PublicOAuthMetadata):Promise<OAuthOperation|null>;
  recordProviderClient(operationId:string,providerClientId:string):Promise<void>;
  finishRegistration(operationId:string):Promise<void>;
  reserveRevocation(actor:string,org:string,clientId:string):Promise<OAuthOperation|null>;
  finishRevocation(operationId:string):Promise<void>;
  markReconciliationRequired(operationId:string):Promise<void>;
}
export interface OAuthAdminProvider {
  register(metadata:PublicOAuthMetadata):Promise<{providerClientId:string}>;
  verifyRegistration(id:string,metadata:PublicOAuthMetadata):Promise<{providerClientId:string}>;
  revoke(id:string):Promise<void>;
}
export class OAuthRegistryUnavailable extends Error {
  constructor(){super("oauth_registry_reconciliation_required");}
}
export function createOAuthRegistry(store:OAuthRegistryStore,provider:OAuthAdminProvider){
  async function uncertain(id:string):Promise<never>{
    // Reservation remains durable even if this status update also fails.
    try {await store.markReconciliationRequired(id);} catch {/* fail closed */}
    throw new OAuthRegistryUnavailable();
  }
  return {
    async register(actor:string,org:string,metadata:PublicOAuthMetadata){
      const operation=await store.reserveRegistration(actor,org,metadata);
      if(!operation)return null;
      try {
        const registered=await provider.register(operation.metadata);
        await store.recordProviderClient(operation.id,registered.providerClientId);
        await provider.verifyRegistration(registered.providerClientId,operation.metadata);
        await store.finishRegistration(operation.id);
        return {id:operation.id,provider_client_id:registered.providerClientId};
      }catch{
        return uncertain(operation.id);
      }
    },
    async revoke(actor:string,org:string,clientId:string){
      const operation=await store.reserveRevocation(actor,org,clientId);
      if(!operation)return false;
      try{
        if(!operation.providerClientId)throw new OAuthProviderError("mismatch");
        await provider.revoke(operation.providerClientId);
        await store.finishRevocation(operation.id);
        return true;
      }catch{
        return uncertain(operation.id);
      }
    }
  };
}
