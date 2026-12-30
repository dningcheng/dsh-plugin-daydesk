import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { channel, endpoint, historyAddress, remember } from "./socket.mjs";
import { createStore } from "./store.mjs";
test(
  "loopback websocket handshake, bidirectional text, binary and server close",
  { timeout: 5000 },
  async (t) => {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    let client;
    t.after(async () => {
      client?.stop();
      for (const c of server.clients) c.terminate();
      await new Promise((resolve) => server.close(resolve));
    });
    await once(server, "listening");
    server.on("connection", (peer) =>
      peer.on("message", (bytes) => {
        peer.send(bytes.toString());
        peer.send(Buffer.from([1, 2, 3]));
        peer.close(1000, "done");
      }),
    );
    const text = '{"消息":"工作空间"}',
      events = [];
    await new Promise((resolve, reject) => {
      client = channel((kind, data) => {
        events.push([kind, data]);
        if (kind === "open") client.send(text);
        if (kind === "close") resolve();
        if (kind === "error" || kind === "timeout") reject(Error(kind));
      });
      client.connect(endpoint(`ws://127.0.0.1:${server.address().port}/echo`));
    });
    assert.deepEqual(events.slice(1), [
      ["out", text],
      ["in", text],
      ["binary", 3],
      ["close", "1000 done"],
    ]);
    assert.throws(() => client.send(text), /closed/);
  },
);
test("websocket history strips queries, deduplicates, limits, persists and restores", async () => {
  const address = historyAddress(
    endpoint("wss://example.org/echo?test=private"),
  );
  assert.equal(address, "wss://example.org/echo");
  let list = [];
  for (let i = 0; i < 120; i++)
    list = remember(list, "ws://example.org/" + i, "");
  list = remember(remember(list, address, "one"), address, "two");
  assert.equal(list.length, 100);
  assert.equal(list[0].name, "two");
  assert.equal(list.filter((x) => x.address === address).length, 1);
  let stored = {};
  const call = async (action, input) => {
    if (action === "open") return { data: stored, rev: 0, token: "test" };
    if (action === "save") stored = JSON.parse(JSON.stringify(input.data));
    return { rev: 1 };
  };
  const first = createStore(call);
  await first.open();
  first.set("websocket", list);
  await first.flush();
  const second = createStore(call);
  await second.open();
  assert.deepEqual(second.get("websocket"), list);
  for (const url of [
    "https://example.org",
    "ws://",
    "ws://a:b@example.org",
    "ws://host:1234/",
    "ws://example.org/#x",
  ])
    assert.throws(() => endpoint(url, "host:1234"));
});
test("timeout cancels a pending socket and ignores stale callbacks", async () => {
  let socket;
  class Pending {
    constructor() {
      socket = this;
    }
    close() {
      this.closed = true;
    }
  }
  let late;
  const event = await new Promise((resolve) => {
    const c = channel(resolve, Pending, 10);
    c.connect(endpoint("ws://example.org/"));
    late = socket.onopen;
  });
  assert.equal(event, "timeout");
  assert.equal(socket.closed, true);
  late();
  assert.equal(socket.onmessage, null);
});
function fixture(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sockets = [],
    events = [];
  class Socket {
    readyState = 0;
    constructor() {
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    drop() {
      this.readyState = 3;
      this.onclose({ code: 1006, reason: "" });
    }
    close() {
      this.readyState = 3;
    }
  }
  const client = channel((...event) => events.push(event), Socket);
  const connect = () => client.connect(endpoint("ws://example.org/echo"));
  connect();
  return {
    client,
    sockets,
    events,
    connect,
    tick: (ms) => t.mock.timers.tick(ms),
  };
}
test("default off, enabling after disconnect does not start a connection", (t) => {
  const { client, sockets, tick } = fixture(t);
  sockets[0].open();
  sockets[0].drop();
  client.setAutoReconnect(true);
  tick(60000);
  assert.equal(sockets.length, 1);
});
test("manual stop always wins even with auto enabled or late events", (t) => {
  const { client, sockets, tick, connect } = fixture(t);
  client.setAutoReconnect(true);
  sockets[0].open();
  const late = sockets[0].onclose;
  client.stop();
  late({ code: 1000 });
  tick(60000);
  assert.equal(sockets.length, 1);
  connect();
  sockets[1].open();
  sockets[1].drop();
  client.stop();
  tick(60000);
  assert.equal(sockets.length, 2);
});
test("only a previously established connection retries, once per failure, with backoff", (t) => {
  const { client, sockets, tick, connect, events } = fixture(t);
  client.setAutoReconnect(true);
  sockets[0].onerror();
  tick(60000);
  assert.equal(sockets.length, 1);
  connect();
  sockets[1].open();
  sockets[1].drop();
  tick(999);
  assert.equal(sockets.length, 2);
  tick(1);
  const stale = sockets[2].onclose;
  sockets[2].onerror();
  stale({ code: 1006 });
  tick(2000);
  assert.equal(sockets.length, 4);
  sockets[3].open();
  sockets[3].drop();
  assert.deepEqual(
    events.filter(([k]) => k === "waiting").map((e) => e[1]),
    [1, 2, 1],
  );
  client.setAutoReconnect(false);
  tick(60000);
  assert.equal(sockets.length, 4);
});
test("disabling while retry handshake in progress cancels it", (t) => {
  const { client, sockets, tick } = fixture(t);
  client.setAutoReconnect(true);
  sockets[0].open();
  sockets[0].drop();
  tick(1000);
  client.setAutoReconnect(false);
  assert.equal(sockets[1].readyState, 3);
  tick(60000);
  assert.equal(sockets.length, 2);
});
