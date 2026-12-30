import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { gzipSync } from "node:zlib";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { apply } from "../index.js";
import { createStore } from "./store.mjs";
import { buildRequest } from "./request.mjs";
import { media, packRequest } from "../http.js";

test(
  "owner route to a local API without CORS headers",
  { timeout: 10000 },
  async (t) => {
    const temp = await mkdtemp(path.join(os.tmpdir(), "daydesk-http-"));
    const prior = process.env.DSH_PROFILE_DIR;
    process.env.DSH_PROFILE_DIR = temp;
    let route, dispose;
    const log = [];
    const api = createServer(async (req, res) => {
      const chunks = [];
      for await (const b of req) chunks.push(b);
      const body = Buffer.concat(chunks);
      log.push({
        url: req.url,
        method: req.method,
        headers: req.headers,
        body,
      });
      res.setHeader("X-Demo", "ok");
      res.setHeader("Set-Cookie", "sample=ignored");
      if (req.url === "/slow") return;
      if (req.url === "/large") return res.end("x".repeat(2097160));
      if (req.url === "/redirect") {
        res.writeHead(302, { Location: "/never" });
        return res.end();
      }
      if (req.url === "/error") {
        res.writeHead(422);
        return res.end("invalid");
      }
      res.setHeader("Content-Encoding", "gzip");
      res.end(gzipSync("响应正常"));
    });
    t.after(async () => {
      api.closeAllConnections();
      api.close();
      await dispose?.();
      if (prior === undefined) delete process.env.DSH_PROFILE_DIR;
      else process.env.DSH_PROFILE_DIR = prior;
      assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
      assert(path.basename(temp).startsWith("daydesk-http-"));
      await rm(temp, { recursive: true, force: true });
    });
    api.listen(0, "127.0.0.1");
    await once(api, "listening");
    const base = "http://127.0.0.1:" + api.address().port;
    apply({
      effect: (fn) => (dispose = fn()),
      connection: {
        fetch: {
          register: (r) => {
            route = r;
            return async () => {};
          },
        },
      },
    });
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, route.path);
      const req = new Request("http://localhost:50000" + url, init);
      req.headers.set("cookie", "host=only");
      req.headers.set("host", "localhost:50000");
      return route.fetch(req);
    });
    const store = createStore();
    await store.open();
    assert.equal(store.status, "ready");
    const field = (key, value) => ({ key, value });
    const prepare = (url, opts = {}) =>
      buildRequest({
        url: base + url,
        method: "POST",
        params: [],
        headers: [],
        ...opts,
      });
    const send = (url, opts = {}, signal) =>
      store.sendHttp(prepare(url, opts), opts.method || "POST", signal);
    const r = await send("/echo", {
      body: '{"ok":true}',
      params: [field("q", "a b")],
      headers: [
        field("Content-Type", "application/json"),
        field("X-Test", "hello"),
      ],
    });
    assert.equal(r.status, "200 OK");
    assert.equal(r.raw, "响应正常");
    assert.match(r.headers, /x-demo: ok/);
    assert.doesNotMatch(r.headers, /set-cookie|access-control-allow-origin/i);
    assert.equal(log.length, 1);
    assert.equal(log[0].url, "/echo?q=a+b");
    assert.equal(log[0].headers.cookie, undefined);
    assert.equal(log[0].headers["x-test"], "hello");
    assert.equal(log[0].body.toString(), '{"ok":true}');
    await send("/encode", {
      bodyMode: "encoded",
      encoded: [field("q", "a&b")],
    });
    assert.equal(log.at(-1).body.toString(), "q=a%26b");
    await send("/upload", {
      bodyMode: "multipart",
      multipart: [
        field("title", "demo"),
        {
          key: "docs",
          type: "file",
          files: [
            new File([new Uint8Array([1, 0, 255])], "a.bin"),
            new File(["test"], "b.txt"),
          ],
        },
      ],
    });
    const upload = log.at(-1);
    const form = await new Response(upload.body, {
      headers: { "Content-Type": upload.headers["content-type"] },
    }).formData();
    assert.equal(form.get("title"), "demo");
    assert.equal(form.getAll("docs").length, 2);
    assert.deepEqual(
      [...new Uint8Array(await form.get("docs").arrayBuffer())],
      [1, 0, 255],
    );
    assert.equal(
      (await send("/redirect", { method: "GET" })).status,
      "302 Found",
    );
    assert.equal(log.at(-1).url, "/redirect");
    assert.equal((await send("/error")).raw, "invalid");
    const big = await send("/large");
    assert(big.cut);
    assert.equal(big.raw.length, 2097152);
    const c = new AbortController();
    const received = once(api, "request");
    const task = send("/slow", {}, c.signal);
    await received;
    c.abort();
    await assert.rejects(task, /httpAbort/);
    const next = once(api, "request");
    const pending = send("/slow");
    await next;
    await store.lock();
    await assert.rejects(pending, /httpAbort/);
    const envelope = await packRequest("not-open", prepare("/echo"), "POST");
    const rejected = await route.fetch(
      new Request("http://localhost" + route.path, {
        method: "POST",
        body: envelope,
        headers: { "content-type": media },
      }),
    );
    assert.equal((await rejected.json()).error, "locked");
  },
);
