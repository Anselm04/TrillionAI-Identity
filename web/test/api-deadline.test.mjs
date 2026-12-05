import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { IdentityApiDeadlineExceeded, identityApiDeadlineMessage,
  readIdentityApiResponse } from "../src/api-deadline.ts";

test("authenticated fetch deadline covers the response body and never repeats an uncertain write", async () => {
  const calls = [];
  const server = createServer((request, response) => {
    calls.push([request.method, request.url]);
    if (request.url === "/no-headers") return;
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/write-response") {
      response.writeHead(200);
      response.write('{"updated":');
      return;
    }
    response.end('{"ok":true}');
  });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const url = path => new URL(path, `http://127.0.0.1:${server.address().port}`);
  try {
    await assert.rejects(readIdentityApiResponse(url("/no-headers"), {method:"GET"}, 400), IdentityApiDeadlineExceeded);
    await assert.rejects(readIdentityApiResponse(url("/write-response"), {method:"POST",body:"{}"}, 400), IdentityApiDeadlineExceeded);
    const {response,data} = await readIdentityApiResponse(url("/complete"), {method:"GET"}, 3000);
    assert.equal(response.status,200);
    assert.deepEqual(data,{ok:true});
    assert.deepEqual(calls,[["GET","/no-headers"],["POST","/write-response"],["GET","/complete"]]);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  assert.equal(identityApiDeadlineMessage("GET"),"The Identity server took too long to respond.");
  assert.match(identityApiDeadlineMessage("DELETE"),/Check the current state before retrying/);
});
