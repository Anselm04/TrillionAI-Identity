import assert from "node:assert/strict";
import test from "node:test";
import { observeBrowserSession } from "../src/observe-browser-session.ts";

function fixture() {
  let receive;
  let detached = 0;
  const published = [];
  const stop = observeBrowserSession(listener => {
    receive = listener;
    return () => { detached++; };
  }, (event, state) => published.push([event, state]));
  return { emit: (event, state) => receive(event, state), published, stop, detached: () => detached };
}

test("the first signed-out initial snapshot resolves startup", () => {
  const x = fixture();
  x.emit("INITIAL_SESSION", null);
  assert.deepEqual(x.published, [["INITIAL_SESSION", null]]);
  x.stop();
});

test("late startup state cannot replace a newer sign-out", () => {
  const x = fixture();
  x.emit("SIGNED_OUT", null);
  x.emit("INITIAL_SESSION", { account: "previous" });
  assert.deepEqual(x.published, [["SIGNED_OUT", null]]);
  x.stop();
});

test("late initial snapshot cannot overwrite account recovery or a new sign-in", () => {
  const x = fixture();
  const recovering = { account: "recovering" };
  const newSession = { account: "new" };
  x.emit("PASSWORD_RECOVERY", recovering);
  x.emit("INITIAL_SESSION", null);
  x.emit("SIGNED_IN", newSession);
  x.emit("TOKEN_REFRESHED", newSession);
  assert.deepEqual(x.published, [
    ["PASSWORD_RECOVERY", recovering], ["SIGNED_IN", newSession], ["TOKEN_REFRESHED", newSession],
  ]);
  x.stop();
});

test("unsubscribes once and discards late events after unmount", () => {
  const x = fixture();
  x.stop();
  x.stop();
  x.emit("SIGNED_IN", { account: "later" });
  assert.deepEqual(x.published, []);
  assert.equal(x.detached(), 1);
});
