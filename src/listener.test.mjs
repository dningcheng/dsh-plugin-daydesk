import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocket } from "ws";
import built from "../listener.cjs";
import { createStore } from "./store.mjs";
import { vault } from "../vault.js";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
test(
  "bundled listener: workspace controls, two external clients, echo, broadcast, stop, port reuse and lock",
  { timeout: 7000 },
  async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "daydesk-ws-"));
    const service = built.listener(),
      other = built.listener(),
      db = vault(root, service),
      store = createStore((action, body) => db.run({ action, ...body }));
    t.after(async () => {
      service.dispose();
      other.dispose();
      assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
      assert(path.basename(root).startsWith("daydesk-ws-"));
      await fs.rm(root, { recursive: true, force: true });
    });
    await store.open();
    const run = (data) => store.wsServer(data);
    const start = { op: "start", endpoint: "chat", port: 0, echo: true };
    const result = await run(start);
    assert.equal(result.addresses.length, 1);
    const [address] = result.addresses;
    assert.match(address, /^ws:\/\/127\.0\.0\.1:\d+\/chat$/);
    const port = Number(new URL(address).port);
    await assert.rejects(other.run({ ...start, port }), /occupied/);
    const wrong = new WebSocket(address + "-other");
    await once(wrong, "error");
    const a = new WebSocket(address),
      b = new WebSocket(address);
    await Promise.all([once(a, "open"), once(b, "open")]);
    const msg = once(a, "message");
    a.send("本机测试");
    assert.equal(String((await msg)[0]), "本机测试");
    const status = await run({ op: "status" });
    assert.equal(status.clients, 2);
    assert.equal(status.events.at(-1).text, "本机测试");
    const replies = [once(a, "message"), once(b, "message")];
    await run({ op: "send", text: "hello" });
    for (const [value] of await Promise.all(replies))
      assert.equal(String(value), "hello");
    const ended = [once(a, "close"), once(b, "close")];
    await run({ op: "stop" });
    await Promise.all(ended);
    await run({ ...start, port });
    await store.lock();
    await other.run({ ...start, port });
    other.dispose();
    await assert.rejects(run({ op: "start" }), /locked/);
  },
);
test("listener rejects invalid settings without opening ports", async () => {
  const server = built.listener();
  try {
    for (const input of [
      { ip: "0.0.0.0" },
      { endpoint: "../bad" },
      { port: 65536 },
      { endpoint: "ws://wrong" },
      { endpoint: "/ws?q=abc" },
    ])
      await assert.rejects(
        server.run({ op: "start", endpoint: "/ws", port: 0, ...input }),
      );
  } finally {
    server.dispose();
  }
});
