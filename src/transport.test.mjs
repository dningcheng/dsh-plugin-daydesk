import test from "node:test";
import assert from "node:assert/strict";
import { inject } from "../index.js";
import { mkdtemp, stat, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { apply } from "../index.js";

test("DSH owner-only Fetch channel initializes storage without peer or socket assumptions", async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "daydesk-route-"));
  const previous = process.env.DSH_PROFILE_DIR;
  let route, dispose;
  t.after(async () => {
    await dispose?.();
    if (previous === undefined) delete process.env.DSH_PROFILE_DIR;
    else process.env.DSH_PROFILE_DIR = previous;
    assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith("daydesk-route-"));
    await rm(temp, { recursive: true, force: true });
  });
  process.env.DSH_PROFILE_DIR = temp;
  apply({
    effect(fn) {
      dispose = fn();
    },
    connection: {
      fetch: {
        register(r) {
          route = r;
          return async () => {};
        },
      },
    },
  });
  assert.deepEqual(inject, ["connection"]);
  assert.equal(route.path, "/api/daydesk/v3");
  assert.deepEqual(route.methods, ["POST"]);
  assert.equal(route.requestBody, "streaming");
  async function post(body, headers = {}) {
    const req = new Request("http://localhost" + route.path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const response = await route.fetch(req);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return { status: response.status, result: await response.json() };
  }
  const open = { action: "open" };
  const desktop = await post(open);
  assert.equal(desktop.status, 200);
  assert.equal(desktop.result.dir, path.join(temp, ".daydesk"));
  assert(
    (
      await stat(path.join(desktop.result.dir, "daydesk-data", "tools.json"))
    ).isFile(),
  );
  const token = desktop.result.token;
  assert.equal(
    (
      await post(
        { action: "status", token },
        { "sec-fetch-site": "same-origin" },
      )
    ).result.open,
    true,
  );
  assert.equal(
    (await post({ action: "status", token: "invalid" })).result.open,
    false,
  );
  assert.equal(
    (await post({ action: "month", month: "2026-12" })).result.error,
    "locked",
  );
  assert.equal(
    (await post({ action: "open", padding: "x".repeat(17 * 1024 * 1024) }))
      .status,
    413,
  );
  assert.equal((await post({ action: "lock", token })).status, 200);
  assert.equal((await post(open)).result.error, "locked");
  assert.equal((await post({ ...open, password: "1111" })).status, 200);
});
