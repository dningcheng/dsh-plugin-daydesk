import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomBytes, createCipheriv, scryptSync } from "node:crypto";
import { vault } from "../vault.js";
async function temp(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "daydesk-json-"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(home)), path.resolve(os.tmpdir()));
    assert(path.basename(home).startsWith("daydesk-json-"));
    await fs.rm(home, { recursive: true, force: true });
  });
  return home;
}
function oldFormat(data) {
  const salt = randomBytes(16),
    iv = randomBytes(12),
    key = scryptSync("old-pass", salt, 32, {
      N: 32768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
  const c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([
    salt,
    iv,
    c.update(JSON.stringify(data)),
    c.final(),
    c.getAuthTag(),
  ]);
}
const entry = (log) => ({ tasks: [], log });
const json = async (file) => JSON.parse(await fs.readFile(file, "utf8"));
test("migrate ten years of encrypted data once; monthly edits leave tools and other months intact", async (t) => {
  const home = await temp(t),
    db = vault(home),
    root = path.join(home, "daydesk-data"),
    folder = path.join(root, "calendar"),
    old = path.join(home, "daydesk.vault");
  const days = {};
  for (let i = 0; i < 120; i++) {
    const day = new Date(Date.UTC(2017, i, 1)).toISOString().slice(0, 10);
    days[day] = entry("log " + i);
  }
  const bytes = oldFormat({ days, json: "tool draft" });
  await fs.writeFile(old, bytes);
  await fs.writeFile(
    path.join(home, "location.json"),
    JSON.stringify({ base: home }),
  );
  await assert.rejects(
    db.run({ action: "open", password: "bad-pass" }),
    /password/,
  );
  await assert.rejects(fs.stat(root), { code: "ENOENT" });
  const { token, data } = await db.run({
    action: "open",
    password: "old-pass",
  });
  assert.deepEqual(data, { json: "tool draft" });
  assert.deepEqual(await fs.readFile(old), bytes);
  assert.equal((await fs.readdir(folder)).length, 120);
  const tool = path.join(root, "tools.json"),
    jan = path.join(folder, "2017-01.json"),
    dec = path.join(folder, "2026-12.json");
  const before = await Promise.all([jan, tool].map((f) => fs.stat(f)));
  assert.equal((await json(jan))["2017-01-01"].log, "log 0");
  assert.deepEqual(await json(tool), data);
  await db.run({
    action: "saveMonth",
    token,
    rev: 0,
    month: "2026-12",
    days: { "2026-12-31": entry("year end") },
  });
  assert.deepEqual(await json(dec), {
    "2026-12-01": entry("log 119"),
    "2026-12-31": entry("year end"),
  });
  for (const [i, file] of [jan, tool].entries()) {
    const after = await fs.stat(file);
    assert.equal(after.ino, before[i].ino);
    assert.equal(after.mtimeMs, before[i].mtimeMs);
  }
  await assert.rejects(
    db.run({
      action: "saveMonth",
      token,
      rev: 1,
      month: "2026-12",
      days: { "2027-01-01": entry("wrong month") },
    }),
    /invalid/,
  );
  await db.run({ action: "lock", token });
  await fs.writeFile(jan, "invalid JSON");
  const reopened = await vault(home);
  const session = await reopened.run({ action: "open", password: "old-pass" });
  assert.equal(
    (
      await reopened.run({
        action: "month",
        token: session.token,
        month: "2026-12",
      })
    ).days["2026-12-31"].log,
    "year end",
  );
  await assert.rejects(
    reopened.run({ action: "month", token: session.token, month: "2017-01" }),
  );
  assert.equal(await fs.readFile(jan, "utf8"), "invalid JSON");
});
