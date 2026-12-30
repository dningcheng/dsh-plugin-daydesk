import { dueAlarms, expiredOnce } from "./alarms.js";
import fs from "node:fs/promises";
import path from "node:path";
import {
  randomBytes,
  randomUUID,
  createDecipheriv,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt),
  limit = 16 * 1024 * 1024;
const root = (base) => path.join(base, "daydesk-data");
const monthPattern = /^\d{4}-(0[1-9]|1[012])$/;
function fail(code) {
  throw Object.assign(Error(code), { reason: code });
}
function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("invalid");
  return value;
}
async function keyFor(password, salt) {
  if (
    typeof password !== "string" ||
    password.length < 4 ||
    password.length > 128
  )
    fail("password");
  return derive(password, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
}
async function verifier(password) {
  const salt = randomBytes(16);
  return {
    salt: salt.toString("hex"),
    hash: (await keyFor(password, salt)).toString("hex"),
  };
}
async function verify(base, password) {
  const entry = await read(path.join(root(base), "lock.json"));
  if (!/^[a-f0-9]{32}$/.test(entry.salt) || !/^[a-f0-9]{64}$/.test(entry.hash))
    fail("storage");
  if (
    !timingSafeEqual(
      await keyFor(password, Buffer.from(entry.salt, "hex")),
      Buffer.from(entry.hash, "hex"),
    )
  )
    fail("password");
}
// Read-only compatibility with v1.1. New data files never use this format.
async function legacy(bytes, password) {
  const key = await keyFor(password, bytes.subarray(0, 16));
  try {
    const d = createDecipheriv("aes-256-gcm", key, bytes.subarray(16, 28));
    d.setAuthTag(bytes.subarray(-16));
    return JSON.parse(
      Buffer.concat([d.update(bytes.subarray(28, -16)), d.final()]).toString(),
    );
  } catch {
    fail("password");
  } finally {
    key.fill(0);
  }
}
async function stat(file) {
  try {
    return await fs.lstat(file);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function directory(folder) {
  if (!(await stat(folder))?.isDirectory()) fail("storage");
}
async function read(file, optional = false) {
  const s = await stat(file);
  if (!s && optional) return {};
  if (!s?.isFile() || s.size > limit * 2) fail("storage");
  return object(JSON.parse(await fs.readFile(file, "utf8")));
}
async function write(file, value) {
  let text = JSON.stringify(value, null, 2);
  if (Buffer.byteLength(text) > limit) text = JSON.stringify(value);
  if (Buffer.byteLength(text) > limit) fail("large");
  const temp = path.join(path.dirname(file), ".daydesk-" + randomUUID());
  const h = await fs.open(temp, "wx", 0o600);
  try {
    try {
      await h.writeFile(text + "\n");
      await h.sync();
    } finally {
      await h.close();
    }
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch(() => {});
  }
}
function validMonth(m) {
  if (typeof m !== "string" || !monthPattern.test(m)) fail("invalid");
}
function validate(m, days) {
  validMonth(m);
  for (const [date, record] of Object.entries(object(days))) {
    if (
      date.slice(0, 7) !== m ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !Array.isArray(record?.tasks) ||
      typeof record.log !== "string"
    )
      fail("invalid");
  }
  return days;
}
async function readMonth(base, m) {
  validMonth(m);
  const folder = path.join(root(base), "calendar");
  await directory(folder);
  return validate(m, await read(path.join(folder, m + ".json"), true));
}
async function createTree(base, password, tools, days = {}, source = null) {
  if (await stat(root(base)))
    throw Object.assign(Error("exists"), { code: "EEXIST" });
  const stage = await fs.mkdtemp(path.join(base, ".daydesk-stage-"));
  const calendar = path.join(stage, "calendar");
  try {
    await fs.mkdir(calendar, { mode: 0o700 });
    await write(path.join(stage, "lock.json"), await verifier(password));
    await write(path.join(stage, "tools.json"), object(tools));
    if (source) {
      const folder = path.join(root(source), "calendar");
      await directory(folder);
      for (const f of await fs.readdir(folder)) {
        if (!f.endsWith(".json")) continue;
        const month = f.slice(0, -5);
        validMonth(month);
        await write(path.join(calendar, f), await readMonth(source, month));
      }
    } else {
      const buckets = new Map();
      for (const [day, record] of Object.entries(object(days))) {
        const m = day.slice(0, 7);
        validMonth(m);
        if (!buckets.has(m)) buckets.set(m, {});
        buckets.get(m)[day] = record;
      }
      for (const [m, entries] of buckets)
        await write(path.join(calendar, m + ".json"), validate(m, entries));
    }
    await fs.rename(stage, root(base));
  } catch (e) {
    if (
      path.dirname(stage) === path.resolve(base) &&
      path.basename(stage).startsWith(".daydesk-stage-")
    )
      await fs.rm(stage, { recursive: true, force: true });
    throw e;
  }
}
export function vault(home, server) {
  const pointer = path.join(home, "location.json");
  // The schedule index excludes details. Pending one-offs are readable only after unlock.
  let schedules, alarmFile;
  function indexAlarms(data, base) {
    if (base) alarmFile = path.join(root(base), "tools.json");
    schedules = Array.isArray(data.alarms)
      ? data.alarms
          .filter(Boolean)
          .map(
            ({
              id,
              title,
              enabled,
              repeat,
              days,
              date,
              time,
              created,
            } = {}) => ({
              id,
              title,
              enabled,
              repeat,
              days,
              date,
              time,
              created,
            }),
          )
      : [];
  }
  const receipts = path.join(home, "alarm-receipts.json");
  let seen;
  // Redeliver unacknowledged occurrences across renderer reloads and lost responses.
  const pendingAlarms = new Map();
  let checked = Date.now() - 15 * 60000;
  let cleanedThrough = 0;
  async function alarms(ack) {
    if (!schedules) {
      const location = await read(pointer, true);
      if (
        location.format !== 3 ||
        typeof location.base !== "string" ||
        !path.isAbsolute(location.base)
      )
        return { due: [] };
      await directory(root(location.base));
      indexAlarms(
        await read(path.join(root(location.base), "tools.json")),
        location.base,
      );
    }
    if (!seen) {
      const { keys } = await read(receipts, true);
      seen = new Set(Array.isArray(keys) ? keys : []);
    }
    const now = Date.now();
    const cutoff = new Date(now - 2 * 86400000).toISOString().slice(0, 10);
    const next = new Set(
      [...seen].filter(
        (key) => typeof key === "string" && key.slice(0, 10) >= cutoff,
      ),
    );
    for (const [key, item] of pendingAlarms) {
      if (
        !item.once &&
        !schedules.some(
          (a) => a.enabled && a.id === item.id && a.created === item.created,
        )
      )
        pendingAlarms.delete(key);
    }
    // Deleted one-offs cannot repeat and need no persistent receipt.
    const recurringAck = pendingAlarms.has(ack) && !pendingAlarms.get(ack).once;
    if (recurringAck) next.add(ack);
    if (next.size !== seen.size || recurringAck)
      await write(receipts, { keys: [...next] });
    seen = next;
    pendingAlarms.delete(ack);
    for (const occurrence of dueAlarms(
      schedules,
      checked,
      now,
      new Set(seen),
    )) {
      const { created } = schedules.find((a) => a.id === occurrence.id);
      pendingAlarms.set(occurrence.key, { ...occurrence, created });
    }
    // Keep only unacknowledged notification details in memory, never in the public response.
    if (schedules.some((a) => expiredOnce(a, now))) {
      await directory(path.dirname(alarmFile));
      const saved = await read(alarmFile);
      for (const a of saved.alarms || []) {
        if (!expiredOnce(a, now)) continue;
        const item = pendingAlarms.get(a.date + ":" + a.time + ":" + a.id);
        if (item) Object.assign(item, { once: true, detail: a.detail });
      }
      saved.alarms = saved.alarms.filter((a) => !expiredOnce(a, now));
      await write(alarmFile, saved);
      indexAlarms(saved);
    }
    checked = now;
    cleanedThrough = now;
    return {
      cleanedThrough,
      due: Array.from(pendingAlarms.values(), ({ id, title, key }) => ({
        id,
        title,
        key,
      })),
    };
  }
  let active = null,
    queue = Promise.resolve(),
    tries = 0,
    until = 0;
  function clear() {
    active?.http.abort();
    server?.clear();
    active = null;
  }
  async function authorize(fn) {
    if (Date.now() < until) fail("wait");
    try {
      const value = await fn();
      tries = 0;
      return value;
    } catch (e) {
      if (e.reason === "password" && ++tries >= 5) until = Date.now() + 30000;
      throw e;
    }
  }
  async function open(password) {
    await fs.mkdir(home, { recursive: true, mode: 0o700 });
    const location = (await stat(pointer)) ? await read(pointer) : null;
    const base = location ? location.base : home;
    if (typeof base !== "string" || !path.isAbsolute(base)) fail("storage");
    const old = path.join(base, "daydesk.vault");
    if (await stat(root(base))) {
      await directory(root(base));
      if (!password) fail("locked");
      await authorize(() => verify(base, password));
    } else if (location?.format === 3) fail("storage");
    else if (await stat(old)) {
      if (!password) fail("locked");
      const s = await stat(old);
      if (!s.isFile() || s.size > limit + 44) fail("storage");
      const { days, ...tools } = object(
        await authorize(async () => legacy(await fs.readFile(old), password)),
      );
      await createTree(base, password, tools, days);
    } else {
      if (location) fail("storage");
      await createTree(base, "1111", {});
    }
    if (location?.format !== 3) await write(pointer, { base, format: 3 });
    const data = await read(path.join(root(base), "tools.json"));
    clear();
    active = { base, token: randomUUID(), rev: 0, http: new AbortController() };
    indexAlarms(data, base);
    return { ...info(), token: active.token, data };
  }
  async function execute({
    action,
    token,
    password,
    next,
    dir,
    rev,
    data,
    month,
    days,
  }) {
    if (action === "dueAlarms") return alarms(data?.ack);
    if (action === "status")
      return { open: !!active && active.token === token };
    if (action === "open") return open(password);
    if (!active || token !== active.token) fail("locked");
    if (action === "alarmDetail")
      return { detail: pendingAlarms.get(data?.key)?.detail };
    if (action === "wsServer" && server) return server.run(data);
    if (action === "lock") {
      clear();
      return {};
    }
    const base = active.base;
    await directory(root(base));
    if (action === "month") return { days: await readMonth(base, month) };
    if (rev !== active.rev) fail("conflict");
    if (action === "saveMonth" || action === "importMonth") {
      validate(month, days);
      const prior = await readMonth(base, month);
      const updated =
        action === "importMonth"
          ? { ...days, ...prior }
          : { ...prior, ...days };
      await write(path.join(root(base), "calendar", month + ".json"), updated);
    } else if (action === "save") {
      if ("days" in object(data)) fail("invalid");
      // A concurrent tool save may still carry the previous alarm list.
      if (Array.isArray(data.alarms))
        data = {
          ...data,
          alarms: data.alarms.filter((a) => !expiredOnce(a, cleanedThrough)),
        };
      await write(path.join(root(base), "tools.json"), data);
      indexAlarms(data, base);
    } else if (action === "configure") {
      await authorize(() => verify(base, password));
      if (typeof dir !== "string" || !path.isAbsolute(dir)) fail("directory");
      const dest = await fs.realpath(dir);
      await directory(dest);
      if (dest !== (await fs.realpath(base))) {
        if (await stat(path.join(dest, "daydesk.vault"))) fail("exists");
        await createTree(
          dest,
          next || password,
          await read(path.join(root(base), "tools.json")),
          {},
          base,
        );
        await write(pointer, { base: dest, format: 3 });
        active.base = dest;
        alarmFile = path.join(root(dest), "tools.json");
      } else if (next)
        await write(path.join(root(base), "lock.json"), await verifier(next));
    } else fail("invalid");
    active.rev++;
    return info();
  }
  function info() {
    return { dir: active.base, rev: active.rev };
  }
  return {
    httpSignal(token) {
      return active && active.token === token ? active.http.signal : null;
    },
    run(input) {
      const job = queue.then(() => execute(input));
      queue = job.catch(() => {});
      return job;
    },
    clear,
  };
}
