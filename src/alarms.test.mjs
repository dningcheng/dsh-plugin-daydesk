import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import { dueAlarms, localMinute } from "../alarms.js";
import { vault } from "../vault.js";
import { createAlarmMonitor } from "./alarm-monitor.mjs";
test("23:44:03 save, 23:45 due, delayed 23:46 check on older host", async (t) => {
  const now = new Date("2026-12-28T23:46:20").getTime();
  t.mock.method(Date, "now", () => now);
  const item = {
    ...alarm,
    time: "23:45",
    days: [2, 3, 4, 5, 6, 0, 1],
    created: new Date("2026-12-28T23:44:03").getTime(),
  };
  let unlocked = false,
    online = false,
    acks = [];
  const monitor = createAlarmMonitor(
    { get: () => (unlocked ? [item] : []) },
    async (action, { data }) => {
      if (!online) throw Error("locked");
      if (data) acks.push(data.ack);
      return {
        due: [
          { key: "2026-12-28:23:45:weekly", id: item.id, title: item.title },
        ],
      };
    },
  );
  await monitor.check();
  assert.equal(monitor.snapshot().queue.length, 0);
  unlocked = true;
  await monitor.check();
  await monitor.check();
  assert.equal(monitor.snapshot().queue.length, 1);
  assert.equal(monitor.snapshot().status, "local");
  monitor.close();
  online = true;
  await monitor.check();
  assert.equal(monitor.snapshot().queue.length, 0);
  assert.deepEqual(acks, ["2026-12-28:23:45:weekly"]);
  monitor.test("demo", "example");
  monitor.close();
  assert.equal(acks.length, 1);
});
const alarm = {
  id: "weekly",
  title: "提交周报",
  detail: "内部明细",
  time: "09:30",
  days: [1, 3],
  enabled: true,
  repeat: true,
};
const at = (d, time) => new Date("2026-12-" + d + "T" + time).getTime();
test("weekly schedule, disabled days, duplicate ticks and delayed wake", () => {
  const seen = new Set(),
    check = (d) => dueAlarms([alarm], at(d, "09:29"), at(d, "09:32"), seen);
  assert.equal(check(27).length, 0);
  assert.deepEqual(check(28), [
    { id: "weekly", title: alarm.title, key: "2026-12-28:09:30:weekly" },
  ]);
  assert.equal(check(28).length, 0);
  assert.equal(check(29).length, 0);
  assert.equal(check(30).length, 1);
});
test("midnight, simultaneous alarms, once, disabled and not yet created", () => {
  const once = { ...alarm, repeat: false, date: "2026-12-29", time: "00:00" },
    now = at(29, "00:01");
  const list = [
    once,
    { ...once, id: "second" },
    { ...once, id: "disabled", enabled: false },
    { ...once, id: "late", created: now },
  ];
  assert.deepEqual(
    dueAlarms(list, at(28, "23:59"), now, new Set()).map((a) => a.id),
    ["weekly", "second"],
  );
  assert.equal(
    dueAlarms(list, at(30, "00:00"), at(30, "00:02"), new Set()).length,
    0,
  );
});
test("locked workspace returns only titles; receipts survive host restart", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "daydesk-alarm-test-"));
  t.after(async () => {
    assert.equal(path.dirname(home), path.resolve(os.tmpdir()));
    assert(path.basename(home).startsWith("daydesk-alarm-test-"));
    await fs.rm(home, { recursive: true, force: true });
  });
  const now = at(28, "09:31");
  t.mock.method(Date, "now", () => now);
  const db = vault(home);
  const { token, rev } = await db.run({ action: "open" });
  const item = {
    ...alarm,
    id: "once",
    repeat: false,
    ...localMinute(new Date(now)),
  };
  const future = { ...item, id: "future", time: "10:00" };
  const data = {
    alarms: [
      item,
      alarm,
      future,
      { ...item, id: "disabled", enabled: false },
      { ...item, id: "old", date: "2026-01-01" },
    ],
    other: "keep",
  };
  await db.run({ action: "save", token, rev, data });
  await db.run({ action: "lock", token });
  const host = vault(home),
    key = item.date + ":" + item.time + ":" + item.id;
  const check = async (host) => (await host.run({ action: "dueAlarms" })).due;
  const due = await check(host);
  assert.deepEqual(
    due.find((x) => x.id === "once"),
    { id: item.id, title: item.title, key },
  );
  assert.equal(due.length, 2);
  assert.deepEqual(await check(host), due);
  await assert.rejects(
    host.run({ action: "alarmDetail", data: { key } }),
    /locked/,
  );
  const opened = await host.run({ action: "open", password: "1111" });
  assert.deepEqual(opened.data, { alarms: [alarm, future], other: "keep" });
  const detail = () =>
    host.run({ action: "alarmDetail", token: opened.token, data: { key } });
  assert.equal((await detail()).detail, item.detail);
  await host.run({
    action: "save",
    token: opened.token,
    rev: opened.rev,
    data,
  });
  for (const entry of due)
    await host.run({ action: "dueAlarms", data: { ack: entry.key } });
  assert.equal((await detail()).detail, undefined);
  const restarted = vault(home);
  assert.deepEqual(await check(restarted), []);
  assert.deepEqual(
    (await restarted.run({ action: "open", password: "1111" })).data.alarms,
    [alarm, future],
  );
});
