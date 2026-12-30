import test from "node:test";
import assert from "node:assert/strict";
import {
  dayStatus,
  adjacentDate,
  numberedLogs,
  entriesFor,
  withEntries,
  matchesFor,
  confirmKey,
} from "./journal.mjs";
const old = {
  tasks: [{ title: "交付", detail: "Review", done: false }],
  log: "日报\r\n\r\n保留换行\n末行",
};
test("keep a legacy multiline journal as one entry across append, replace, delete", () => {
  assert.deepEqual(entriesFor(old), [old.log]);
  const appended = withEntries(old, [...entriesFor(old), "下一项", "第三项"]);
  assert.equal(appended.log, old.log + "\n下一项\n第三项");
  const edited = withEntries(
    appended,
    entriesFor(appended).map((text, i) => (i === 1 ? "第二项\n分行" : text)),
  );
  const deleted = withEntries(
    edited,
    entriesFor(edited).filter((_, i) => i !== 0),
  );
  assert.deepEqual(entriesFor(JSON.parse(JSON.stringify(deleted))), [
    "第二项\n分行",
    "第三项",
  ]);
  assert.equal(deleted.log, "第二项\n分行\n第三项");
  assert.deepEqual(deleted.tasks, old.tasks);
  assert.deepEqual(entriesFor(withEntries(deleted, [])), []);
  assert.deepEqual(entriesFor({ ...appended, log: "旧客户端更新" }), [
    "旧客户端更新",
  ]);
});
test("search all entries and task details; preview first actual hit", () => {
  const day = withEntries(old, [old.log, "My Review", "Review notes"]);
  const result = matchesFor(day, "  review ");
  assert.deepEqual(result.logs, ["My Review", "Review notes"]);
  assert.deepEqual(result.tasks, old.tasks);
  assert.deepEqual(matchesFor(day, "末行").logs, [old.log]);
});
test("Enter confirms except multiline shift, repeat, or IME composition", () => {
  const key = { key: "Enter" };
  assert.equal(confirmKey(key), true);
  for (const modifier of [
    { nativeEvent: { isComposing: true } },
    { nativeEvent: { keyCode: 229 } },
    { keyCode: 229 },
    { shiftKey: true },
    { repeat: true },
    { key: "Escape" },
  ])
    assert.equal(confirmKey({ ...key, ...modifier }), false);
});

test("copy day entries in display order, without title or extra spaces", () => {
  assert.equal(
    numberedLogs(["需求评审", "接口联调"]),
    "1.需求评审\n2.接口联调",
  );
  assert.equal(numberedLogs([]), "");
  assert.equal(
    numberedLogs(["多行\n内容", "第二条"]),
    "1.多行\n内容\n2.第二条",
  );
});
test("day navigation crosses years and leap days in local time", () => {
  for (const [date, step, target] of [
    ["2026-12-31", 1, "2027-01-01"],
    ["2027-01-01", -1, "2026-12-31"],
    ["2024-03-01", -1, "2024-02-29"],
    ["2026-02-28", 1, "2026-03-01"],
  ])
    assert.equal(
      +adjacentDate(new Date(date + "T12:00:00"), step),
      +new Date(target + "T12:00:00"),
    );
});

test("calendar search honors independent scopes only when searching", () => {
  const day = withEntries(old, ["Review"]);
  for (const tasks of [true, false])
    for (const logs of [true, false]) {
      assert.deepEqual(matchesFor(day, "review", { tasks, logs }), {
        tasks: tasks ? day.tasks : [],
        logs: logs ? day.logs : [],
      });
      assert.deepEqual(matchesFor(day, "  ", { tasks, logs }), {
        tasks: day.tasks,
        logs: day.logs,
      });
    }
});

test("daily indicators have independent empty, pending, complete and reported states", () => {
  const empty = { tasks: [], log: "" };
  assert.deepEqual(dayStatus(empty), { tasks: null, report: null });
  const tasks = [{ done: true }, { done: false }];
  assert.deepEqual(dayStatus({ ...empty, tasks }), {
    tasks: false,
    report: null,
  });
  assert.deepEqual(dayStatus({ ...empty, tasks: [{ done: true }] }), {
    tasks: true,
    report: null,
  });
  assert.deepEqual(dayStatus({ ...empty, log: "旧记录" }), {
    tasks: null,
    report: false,
  });
  const marked = withEntries({ ...empty, tasks, reported: true }, ["日报"]);
  assert.deepEqual(dayStatus(JSON.parse(JSON.stringify(marked))), {
    tasks: false,
    report: true,
  });
  assert.equal(dayStatus(withEntries(marked, [])).report, null);
  assert.equal(
    dayStatus(withEntries(withEntries(marked, []), ["新日志"])).report,
    false,
  );
});
