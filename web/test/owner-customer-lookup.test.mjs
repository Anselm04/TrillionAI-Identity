import test from "node:test";
import assert from "node:assert/strict";
import { customerLookupMessage, customerLookupSelector, showOwnerCustomerLookup,
  verifiedCustomerLookup } from "../src/owner-customer-lookup.ts";

const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const session = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const customer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
test("the optional panel requires the matching AAL2 owner session", () => {
  assert.equal(showOwnerCustomerLookup("true","owner","aal2",owner,owner,session),true);
  for (const args of [
    [undefined,"owner","aal2",owner,owner,session],
    ["true","admin","aal2",owner,owner,session],
    ["true","owner","aal1",owner,owner,session],
    ["true","owner","aal2",customer,owner,session],
    ["true","owner","aal2",owner,owner,null],
  ]) assert.equal(showOwnerCustomerLookup(...args),false);
});

test("exact lookup projects only the requested valid customer ID", () => {
  const email = customerLookupSelector("email"," Customer@Example.Test ");
  assert.deepEqual(email,{email:"customer@example.test"});
  assert.equal(customerLookupSelector("email","customer"),null);
  assert.equal(customerLookupSelector("customer_id","customer"),null);
  const id = customerLookupSelector("customer_id",customer.toUpperCase());
  assert.deepEqual(id,{customer_id:customer});
  assert.equal(verifiedCustomerLookup({customer_id:customer},id,owner),customer);
  assert.equal(verifiedCustomerLookup({customer_id:session},id,owner),null);
  assert.equal(verifiedCustomerLookup({customer_id:customer,email:"private@example.test"},email,owner),null);
  assert.equal(verifiedCustomerLookup({customer_id:owner},email,owner),null);
  assert.equal(verifiedCustomerLookup([],email,owner),null);
  assert.equal(customerLookupMessage(404),"No customer matched that exact detail.");
  assert.equal(customerLookupMessage(403),"Verify private owner access before searching.");
});
