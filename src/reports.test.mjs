import test from "node:test";
import assert from "node:assert/strict";
import {
  collectLogs,
  reportMessage,
  templatesFor,
  sendReport,
} from "./reports.mjs";
const t = (z) => z;
test("only selected nonblank dated logs, chronological, legacy and multiline", () => {
  const rows = collectLogs(
    ["2026-12-02", "2026-12-01", "2026-11-30", "2026-12-02"],
    {
      "2026-11-30": { log: "A\nB" },
      "2026-12-01": { logs: [" "] },
      "2026-12-02": { logs: ["C", "D"], tasks: [{ title: "private" }] },
      "2026-12-03": { log: "private" },
    },
  );
  assert.deepEqual(rows, [
    { date: "2026-11-30", logs: ["A\nB"] },
    { date: "2026-12-02", logs: ["C", "D"] },
  ]);
  const templates = templatesFor({ get: () => null }, t);
  const text = reportMessage(templates[1], rows, t);
  assert.match(text, /月报/);
  assert.match(text, /2026-11-30/);
  assert.doesNotMatch(text, /private|周报/);
  assert.throws(() => reportMessage(templates[0], [], t), /empty/);
  const custom = [{ title: "复盘", prompt: "按项目总结" }];
  assert.deepEqual(templatesFor({ get: () => custom }, t), custom);
});
function host(workspaceId, ok = true) {
  const events = [];
  const services = {
    workspaces: { initializeDefault: async () => ({ workspaceId }) },
    sessions: {
      create: async (opts) => {
        events.push(opts);
        return "fresh";
      },
      using: async (id, opts, run) => {
        assert.equal(id, "fresh");
        return run({
          ready: Promise.resolve({
            session: {
              prompt: async (blocks, mode) => {
                events.push({ blocks, mode });
                return { ok };
              },
            },
          }),
        });
      },
    },
    uiWorkspace: { openSession: (id) => events.push(id) },
  };
  return { events, get: (key) => services[key] };
}
test("send once to new default session then reveal", async () => {
  const ctx = host("default");
  await sendReport(ctx, "report", new AbortController().signal);
  assert.deepEqual(ctx.events, [
    { workspaceId: "default" },
    { blocks: [{ type: "text", text: "report" }], mode: "queue" },
    "fresh",
  ]);
});
test("no fallback to active workspace and no navigation on rejected submission", async () => {
  const ctx = host();
  await assert.rejects(
    sendReport(ctx, "report", new AbortController().signal),
    /noDefault/,
  );
  assert.deepEqual(ctx.events, []);
  const rejected = host("default", false);
  await assert.rejects(
    sendReport(rejected, "report", new AbortController().signal),
    /send/,
  );
  assert.equal(rejected.events.length, 2);
});
