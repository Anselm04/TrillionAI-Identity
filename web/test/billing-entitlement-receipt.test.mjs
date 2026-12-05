import assert from "node:assert/strict";
import test from "node:test";
import {readBillingEntitlements,readCheckoutPlans,readCheckoutDestination} from "../src/billing-entitlement-receipt.ts";

const item={subscriptionId:"sub_fixture",plan:"fixture",accessUntil:"2030-01-01T00:00:00Z"};
test("a subscription read distinguishes confirmed access from an uncertain response",()=>{
  assert.deepEqual(readBillingEntitlements(200,{active:false,grants:[]}),{active:false,grants:[]});
  assert.deepEqual(readBillingEntitlements(200,{active:true,grants:[item]}),{active:true,grants:[item]});
  assert.equal(readBillingEntitlements(200,{active:true,grants:[]}),null);
  assert.equal(readBillingEntitlements(200,{active:true,grants:[item,item]}),null);
  assert.equal(readBillingEntitlements(200,{active:true,grants:[{...item,accessUntil:"not-a-date"}]}),null);
  assert.equal(readBillingEntitlements(201,{active:true,grants:[item]}),null);
});
test("a malformed plan response is not an apparently empty plan catalog",()=>{
  const plan={id:"example"};
  assert.deepEqual(readCheckoutPlans(200,{plans:[]}),[]);
  assert.deepEqual(readCheckoutPlans(200,{plans:[plan]}),[plan]);
  assert.equal(readCheckoutPlans(200,{plans:[plan,plan]}),null);
  assert.equal(readCheckoutPlans(200,{plans:[{id:""}]}),null);
});

test("checkout confirmation requires 201 and the configured checkout origin",()=>{
  const payload={url:"https://checkout.stripe.com/example"};
  assert.equal(readCheckoutDestination(201,payload)?.origin,"https://checkout.stripe.com");
  assert.equal(readCheckoutDestination(200,payload),null);
  assert.equal(readCheckoutDestination(201,{url:"https://payments.example.invalid/"}),null);
  assert.equal(readCheckoutDestination(201,null),null);
});
