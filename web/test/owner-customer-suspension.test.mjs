import assert from "node:assert/strict";
import test from "node:test";
import { customerSuspensionAction, customerSuspensionPath, parseCustomerSuspension, verifiedCustomerSuspension } from "../src/owner-customer-suspension.ts";

const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const customer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const hold = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

test("the console addresses only a complete exact non-owner UUID", () => {
  assert.equal(customerSuspensionPath(" "+customer.toUpperCase(),owner),"/owner/customers/"+customer+"/suspension");
  assert.equal(customerSuspensionPath(owner,owner),null);
  assert.equal(customerSuspensionPath(customer+"/another",owner),null);
});
test("only exact inspected states allow explicit actions", () => {
  assert.equal(parseCustomerSuspension({state:"suspended",suspension_id:hold,email:"hidden@example.test"}),null);
  assert.equal(parseCustomerSuspension({state:"suspended",suspension_id:"bad"}),null);
  assert.deepEqual(customerSuspensionAction(parseCustomerSuspension({state:"suspended",suspension_id:hold})),
    {action:"restore",confirmation:"RESTORE_CUSTOMER",suspension_id:hold});
  assert.deepEqual(customerSuspensionAction(parseCustomerSuspension({state:"not_suspended_by_workflow"})),
    {action:"suspend",confirmation:"SUSPEND_CUSTOMER"});
  assert.equal(customerSuspensionAction(parseCustomerSuspension({state:"restricted_by_provider_or_conflict"})),null);
  assert.equal(customerSuspensionAction(parseCustomerSuspension({state:"restored"})),null);
});

test("only operation-specific confirmed results report a customer hold change",()=>{
  const suspended={state:"suspended",suspension_id:hold};
  assert.deepEqual(verifiedCustomerSuspension(200,suspended,"suspend"),suspended);
  assert.equal(verifiedCustomerSuspension(201,suspended,"suspend"),null);
  assert.equal(verifiedCustomerSuspension(200,suspended,"restore"),null);
  assert.equal(verifiedCustomerSuspension(200,{state:"restored"},"inspect"),null);
  assert.deepEqual(verifiedCustomerSuspension(200,{state:"restored"},"restore"),{state:"restored"});
});
