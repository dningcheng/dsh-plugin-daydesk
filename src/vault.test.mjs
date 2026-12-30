import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { vault } from "../vault.js";
import { createStore } from "./store.mjs";
test("migration, lock, password rotation, no overwrite, persistence across restart", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "daydesk-spec-"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert(path.basename(root).startsWith("daydesk-spec-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  const home = path.join(root, "home"),
    dest = path.join(root, "work");
  await fs.mkdir(dest);
  const legacy = new Map([
    [
      "daydesk.1.days",
      JSON.stringify({ "2026-12-28": { tasks: [], log: "test-journal" } }),
    ],
    ["wa.endpoints.v1", '[{"name":"test-api"}]'],
  ]);
  globalThis.localStorage = {
    getItem: (k) => legacy.get(k),
    removeItem: (k) => legacy.delete(k),
  };
  let db = vault(home);
  const store = createStore((action, args) => db.run({ action, ...args }));
  await store.open();
  assert.equal(store.status, "ready");
  assert.equal(legacy.size, 0);
  store.set("json", "321");
  store.set("time", { index: 1, draft: "111" });
  await store.lock();
  assert.equal(store.status, "locked");
  assert.equal(store.get("days"), undefined);
  await assert.rejects(db.run({ action: "save", data: {} }), /locked/);
  await store.open("wrong");
  assert.equal(store.status, "locked");
  await store.open("1111");
  assert.equal(store.get("json"), "321");
  await assert.rejects(
    store.configure({ password: "wrong", dir: dest, next: "new-password" }),
    /password/,
  );
  await store.configure({ password: "1111", dir: dest, next: "new-password" });
  assert.equal(store.dir, await fs.realpath(dest));
  assert.equal(
    (await fs.readFile(path.join(dest, "daydesk-data", "tools.json"))).includes(
      "test-journal",
    ),
    false,
  );
  await assert.rejects(
    store.configure({ password: "new-password", dir: home }),
    { code: "EEXIST" },
  );
  await store.lock();
  db = vault(home);
  await store.open();
  assert.equal(store.status, "locked");
  await store.open("1111");
  assert.equal(store.status, "locked");
  await store.open("new-password");
  assert.equal(
    (await store.loadMonths(["2026-12"]))["2026-12-28"].log,
    "test-journal",
  );
  assert.equal(store.get("api")[0].name, "test-api");
  assert.equal(store.get("time").draft, "111");
  await store.configure({
    password: "new-password",
    dir: dest,
    next: "changed",
  });
  await store.lock();
  await store.open("changed");
  assert.equal(store.status, "ready");
  await store.lock();
  await store.flush();
  assert.equal(store.status, "locked");
});
test("lock hides data despite disk failure; recover only after password verification", async () => {
  let broken = false,
    disk = {};
  const store = createStore(async (action, body) => {
    if (action === "save") {
      if (broken) throw Error("storage");
      disk = body.data;
      return { rev: 1 };
    }
    if (action === "open") {
      if (body.password !== "correct") throw Error("password");
      return { token: "test", rev: 0, data: disk };
    }
    return {};
  });
  await store.open("correct");
  broken = true;
  store.set("json", "draft");
  const lock = store.lock();
  assert.equal(store.status, "loading");
  await lock;
  assert.equal(store.status, "locked");
  assert.equal(store.get("json"), undefined);
  await store.open("wrong");
  assert.equal(store.status, "locked");
  await store.open("correct");
  assert.equal(store.status, "recover");
  broken = false;
  store.recover(true);
  await store.flush();
  assert.equal(disk.json, "draft");
  await store.lock();
});
