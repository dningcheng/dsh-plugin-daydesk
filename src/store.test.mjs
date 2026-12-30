import test from "node:test";
import assert from "node:assert/strict";
import { createStore, request } from "./store.mjs";

const dec = "2026-12",
  jan = "2027-01",
  a = `${dec}-01`,
  b = `${dec}-02`,
  c = `${jan}-01`;
const entry = (journal) => ({ journal, tasks: [] });

function fixture(t, legacy = {}) {
  const storage = new Map(Object.entries(legacy));
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k) => storage.get(k),
      removeItem: (k) => storage.delete(k),
    },
  });
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  const db = {
    rev: 0,
    data: { json: "start" },
    days: { [a]: entry("disk") },
    storage,
    calls: [],
  };
  db.store = createStore(async (action, body) => {
    db.calls.push({ action, ...structuredClone(body) });
    await db.before?.(action, body);
    if (action === "open") {
      if (body.password === "wrong") throw Error("password");
      return {
        token: "session",
        rev: db.rev,
        dir: "home",
        data: structuredClone(db.data),
      };
    }
    assert.equal(body.token, "session");
    if (action === "lock") return {};
    if (action === "status") return { open: !db.expired };
    if (action === "month") {
      assert.deepEqual(Object.keys(body).sort(), ["month", "token"]);
      return {
        days: Object.fromEntries(
          Object.entries(db.days).filter(([date]) =>
            date.startsWith(body.month),
          ),
        ),
      };
    }
    assert.equal(body.rev, db.rev);
    if (action === "save") {
      assert(!("days" in body.data));
      db.data = structuredClone(body.data);
    } else if (action === "saveMonth" || action === "importMonth") {
      for (const [date, record] of Object.entries(body.days)) {
        assert.equal(date.slice(0, 7), body.month);
        if (action === "saveMonth" || !(date in db.days))
          db.days[date] = record;
      }
    } else assert.equal(action, "configure");
    return { rev: ++db.rev, dir: `home-${db.rev}` };
  });
  return db;
}

test("403 distinguishes host refusal, old host and plugin checks", async (t) => {
  let body;
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(body, { status: 403 }),
  );
  for (const [raw, message] of [
    ["forbidden", "deskHost"],
    ["", "deskHost"],
    ["{}", "deskLegacy"],
    ['{"error":"deskIdentity"}', "deskIdentity"],
    ['{"error":"deskLocal"}', "deskLocal"],
  ]) {
    body = raw;
    await assert.rejects(request("open"), { message });
  }
});
test("v3 endpoint and header", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ days: {} }),
  );
  await request("month", { token: "session", month: dec });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "/api/daydesk/v3");
  assert.equal(options.headers["X-Daydesk"], "3");
});

test("flat reads deduplicate months, evict least recently used, and retain dirty days", async (t) => {
  const db = fixture(t),
    { store } = db;
  await store.open();
  store.setDay(b, entry("draft"));
  await store.loadMonths([dec, jan, jan, "2027-02"]);
  await store.loadMonths([jan, "2027-03"]);
  assert.deepEqual(await store.loadMonths([jan, dec]), {
    [a]: entry("disk"),
    [b]: entry("draft"),
  });
  assert.deepEqual(
    db.calls.filter((x) => x.action === "month").map((x) => x.month),
    [dec, jan, "2027-02", "2027-03", dec],
  );
  await store.flush();
  assert.deepEqual(db.calls.at(-1).days, { [b]: entry("draft") });
  assert.deepEqual(await store.loadMonths([dec]), db.days);
});

test("edits during reads and writes win; all writers share revisions", async (t) => {
  const db = fixture(t),
    { store } = db;
  await store.open();
  db.before = (action, body) => {
    if (action === "month" && body.month === jan)
      store.setDay(a, entry("first"));
    if (action === "saveMonth" && body.rev === 0) {
      store.setDay(a, entry("second"));
      store.setDay(b, entry("new"));
      store.setDay(c, entry("jan"));
      store.set("json", "tool");
    }
  };
  assert.deepEqual(await store.loadMonths([dec, jan]), { [a]: entry("first") });
  await Promise.all([
    store.flush(),
    store.flush(),
    store.configure({ dir: "next" }),
  ]);
  assert.equal(store.status, "ready");
  assert.equal(store.dir, "home-5");
  assert.equal(db.data.json, "tool");
  assert.deepEqual(db.days, {
    [a]: entry("second"),
    [b]: entry("new"),
    [c]: entry("jan"),
  });
  assert.deepEqual(await store.loadMonths([dec, jan]), db.days);
  assert.deepEqual(
    db.calls.filter((x) => x.action === "saveMonth").map((x) => x.days),
    [
      { [a]: entry("first") },
      { [a]: entry("second"), [b]: entry("new") },
      { [c]: entry("jan") },
    ],
  );
});

test("failed lock restores only uncommitted changes after authentication", async (t) => {
  const db = fixture(t),
    { store } = db;
  await store.open();
  await store.loadMonths([dec, jan]);
  store.setDay(b, entry("saved"));
  store.setDay(c, entry("draft"));
  db.before = (action, body) => {
    if (action === "saveMonth" && body.month === jan) throw Error("storage");
  };
  const locking = store.lock();
  assert.throws(() => store.setDay(a, entry("late")), /locked/);
  await locking;
  assert.equal(store.message, "pending");
  await assert.rejects(store.loadMonths([dec]), /locked/);
  db.days[b] = entry("external");
  db.before = null;
  await store.open("wrong");
  assert.equal(store.status, "locked");
  await store.open("correct");
  assert.equal(store.status, "recover");
  await store.flush();
  assert.equal(store.status, "recover");
  await store.recover(true);
  assert.deepEqual(await store.loadMonths([jan, dec]), {
    [a]: entry("disk"),
    [b]: entry("external"),
    [c]: entry("draft"),
  });
});

test("failed patch retains newer edits; expired sessions can discard drafts", async (t) => {
  const db = fixture(t),
    { store } = db;
  await store.open();
  store.setDay(a, entry("old"));
  db.before = (action) => {
    if (action === "saveMonth") {
      store.setDay(a, entry("new"));
      throw Error("offline");
    }
  };
  await assert.rejects(store.flush(), /offline/);
  assert.equal(store.status, "failed");
  assert.deepEqual(await store.loadMonths([dec]), { [a]: entry("new") });
  db.expired = true;
  await store.check();
  assert.equal(store.status, "locked");
  await store.open();
  await store.recover(false);
  assert.deepEqual(await store.loadMonths([dec]), { [a]: entry("disk") });
});

test("migration retries missing-only imports and removes legacy keys only on success", async (t) => {
  const legacy = JSON.stringify({
    [a]: entry("legacy"),
    [b]: entry("import"),
    [c]: entry("jan"),
  });
  const db = fixture(t, { "daydesk.1.days": legacy, "wa.endpoints.v1": "[]" }),
    { store } = db;
  db.before = (action, body) => {
    if (action === "importMonth" && body.month === jan) throw Error("storage");
  };
  await store.open();
  assert.equal(store.status, "failed");
  assert.equal(db.storage.get("daydesk.1.days"), legacy);
  db.before = null;
  await store.flush();
  assert.equal(db.storage.size, 0);
  assert.deepEqual(store.get("api"), []);
  assert.deepEqual(db.days, {
    [a]: entry("disk"),
    [b]: entry("import"),
    [c]: entry("jan"),
  });
  assert.equal(store.get("days"), undefined);
  assert.equal(db.rev, 4);
});

test("mixed drafts merge with fresh tools; broken legacy entries do not block saves", async (t) => {
  const db = fixture(t),
    { store } = db;
  await store.open();
  store.set("json", "draft");
  store.setDay(b, entry("calendar"));
  db.before = (action) => {
    if (action === "save") throw Error("storage");
  };
  await store.lock();
  db.before = null;
  db.data.time = 123;
  db.storage.set("daydesk.1.days", "bad");
  await store.open();
  await store.recover(true);
  assert.equal(store.status, "failed");
  assert.deepEqual(db.data, { json: "draft", time: 123 });
  assert.deepEqual(db.days[b], entry("calendar"));
  assert.equal(db.storage.get("daydesk.1.days"), "bad");
});
