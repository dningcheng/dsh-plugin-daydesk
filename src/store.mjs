import { packRequest, media } from "../http.js";
import { expiredOnce } from "../alarms.js";
export async function request(action, body = {}, signal) {
  let response;
  try {
    response = await fetch("/api/daydesk/v3", {
      method: "POST",
      signal,
      mode: "same-origin",
      redirect: "error",
      headers: { "Content-Type": "application/json", "X-Daydesk": "3" },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw Error("offline");
  }
  const result = await response.json().catch(() => null);
  if (response.status === 403) {
    const codes = [
      "deskRequest",
      "deskIdentity",
      "deskOwner",
      "deskLocal",
      "deskOrigin",
    ];
    if (codes.includes(result?.error)) throw Error(result.error);
    throw Error(
      result && Object.keys(result).length === 0 ? "deskLegacy" : "deskHost",
    );
  }
  if (!response.ok || !result)
    throw Error(
      result?.error ||
        {
          401: "unauthorized",
          404: "missing",
          413: "large",
          503: "unavailable",
        }[response.status] ||
        "offline",
    );
  return result;
}
function monthOf(date) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date))
    throw Error("invalid");
  return date.slice(0, 7);
}

export function createStore(call = request) {
  const listeners = new Set(),
    cache = new Map();
  let data = {},
    tools = {},
    edits = new Map(),
    token,
    rev,
    dir,
    pending,
    migrating = false,
    shielding = false,
    timer,
    queue = Promise.resolve(),
    status = "loading",
    message = "";
  function notify(value, error = "") {
    if (shielding && value !== "locked") return;
    status = value;
    message = error;
    for (const f of listeners) f();
  }
  // Reads share the write queue so a late month response cannot roll back a save.
  function enqueue(fn) {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  }
  function requireOpen() {
    if (!token || shielding || pending) throw Error("locked");
  }
  function dirty() {
    return edits.size || Object.keys(tools).length;
  }
  function changed() {
    notify("saving");
    clearTimeout(timer);
    timer = setTimeout(() => enqueue(save).catch(() => {}), 250);
  }
  function seal() {
    clearTimeout(timer);
    if (dirty()) pending = { tools, edits };
    tools = {};
    edits = new Map();
    cache.clear();
    token = undefined;
    data = {};
    dir = undefined;
    shielding = false;
    notify("locked", pending ? "pending" : "locked");
  }
  async function commit(action, body) {
    const result = await call(action, { ...body, token, rev });
    rev = result.rev;
    dir = result.dir ?? dir;
  }
  async function migrate() {
    const storage = globalThis.localStorage;
    const old = storage?.getItem("daydesk.1.days");
    if (old != null) {
      const days = JSON.parse(old),
        months = new Map();
      if (!days || typeof days !== "object" || Array.isArray(days))
        throw Error("invalid");
      for (const [date, record] of Object.entries(days)) {
        const month = monthOf(date);
        if (!months.has(month)) months.set(month, {});
        months.get(month)[date] = record;
      }
      for (const [month, days] of months) {
        await commit("importMonth", { month, days });
        cache.delete(month);
      }
      if (storage.getItem("daydesk.1.days") === old)
        storage.removeItem("daydesk.1.days");
    }
    const api = storage?.getItem("wa.endpoints.v1");
    if (api != null) {
      if (data.api === undefined) {
        const imported = JSON.parse(api);
        await commit("save", { data: { ...data, api: imported } });
        data = { api: imported, ...data };
        if (storage.getItem("wa.endpoints.v1") === api)
          storage.removeItem("wa.endpoints.v1");
      } else if (
        JSON.stringify(data.api) === api &&
        !Object.hasOwn(tools, "api")
      )
        storage.removeItem("wa.endpoints.v1");
    }
    migrating = false;
  }
  // Detach the submitted patch; edits made during the request belong to
  // the next revision. On failure, newer values win over the failed patch.
  async function save() {
    if (!token || pending) return;
    clearTimeout(timer);
    try {
      // A broken legacy entry must not prevent saving new workspace edits.
      while (dirty() || migrating) {
        if (!dirty()) {
          await migrate();
          continue;
        }
        if (Object.keys(tools).length) {
          const patch = tools;
          tools = {};
          try {
            await commit("save", { data });
          } catch (e) {
            tools = { ...patch, ...tools };
            throw e;
          }
        }
        if (edits.size) {
          const [month, days] = edits.entries().next().value;
          edits.delete(month);
          try {
            await commit("saveMonth", { month, days });
          } catch (e) {
            edits.set(month, { ...days, ...edits.get(month) });
            throw e;
          }
          if (cache.has(month)) Object.assign(cache.get(month), days);
        }
      }
      notify("ready");
    } catch (e) {
      if (e.message === "locked") seal();
      else notify("failed", e.message);
      throw e;
    }
  }
  return {
    pruneAlarms(cutoff) {
      if (!token || shielding || pending || !Array.isArray(data.alarms)) return;
      const alarms = data.alarms.filter((a) => !expiredOnce(a, cutoff));
      if (alarms.length === data.alarms.length) return;
      data = { ...data, alarms };
      if (tools.alarms) tools.alarms = alarms;
    },
    async alarmDetail(key) {
      requireOpen();
      const result = await call("alarmDetail", { token, data: { key } });
      requireOpen();
      return result.detail;
    },
    async sendHttp(prepared, method, signal) {
      requireOpen();
      const body = await packRequest(token, prepared, method);
      requireOpen();
      const response = await fetch("/api/daydesk/v3", {
        method: "POST",
        body,
        signal,
        headers: { "Content-Type": media, "X-Daydesk": "3" },
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
      });
      const result = await response.json().catch(() => null);
      if (result?.error === "storage" || response.status === 404)
        throw Error("httpVersion");
      if (response.status === 413) throw Error("httpLarge");
      if (result?.error) throw Error(result.error);
      if (!response.ok || !result?.status) throw Error("httpHost");
      return result;
    },
    async wsServer(data) {
      requireOpen();
      return call("wsServer", { token, data });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    snapshot: () => status + ":" + message,
    get status() {
      return status;
    },
    get message() {
      return message;
    },
    get dir() {
      return dir;
    },
    get: (key, fallback) => data[key] ?? fallback,
    set(key, value) {
      requireOpen();
      if (key === "days") throw Error("invalid");
      data = { ...data, [key]: value };
      tools[key] = value;
      changed();
    },
    setDay(date, record) {
      requireOpen();
      const month = monthOf(date);
      if (!edits.has(month)) edits.set(month, {});
      edits.get(month)[date] = record;
      changed();
    },
    loadMonths(months) {
      return enqueue(async () => {
        requireOpen();
        const days = {},
          requested = new Set(months);
        for (const month of requested) {
          let records = cache.get(month);
          if (!records) {
            try {
              const result = await call("month", { token, month });
              records = { ...result.days };
            } catch (e) {
              if (e.message === "locked") seal();
              throw e;
            }
            requireOpen();
          }
          cache.delete(month);
          cache.set(month, records);
          if (cache.size > 3) cache.delete(cache.keys().next().value);
          Object.assign(days, records);
        }
        // Include edits made while any of the requested months was loading.
        for (const month of requested) Object.assign(days, edits.get(month));
        return days;
      });
    },
    flush: () => enqueue(save),
    recover(restore) {
      if (status !== "recover" || !pending) return;
      if (restore) {
        ({ tools, edits } = pending);
        data = { ...data, ...tools };
      }
      pending = undefined;
      notify("saving");
      return enqueue(save).catch(() => {});
    },
    open(password) {
      return enqueue(async () => {
        if (token) return;
        notify("loading");
        try {
          const result = await call("open", { password });
          ({ token, data, rev, dir } = result);
          migrating = true;
        } catch (e) {
          notify(
            ["locked", "password", "wait"].includes(e.message)
              ? "locked"
              : "error",
            pending && e.message === "locked" ? "pending" : e.message,
          );
          return;
        }
        if (pending) notify("recover");
        else await save().catch(() => {});
      });
    },
    lock() {
      notify("loading");
      shielding = true;
      clearTimeout(timer);
      return enqueue(async () => {
        try {
          await save();
        } catch {}
        const previous = token;
        seal();
        if (previous) await call("lock", { token: previous });
      });
    },
    configure(input) {
      return enqueue(async () => {
        requireOpen();
        await save();
        try {
          await commit("configure", input);
        } catch (e) {
          if (e.message === "locked") seal();
          throw e;
        }
        if (!dirty()) notify("ready");
      });
    },
    async check() {
      const old = token;
      if (!old) return;
      const result = await call("status", { token: old });
      if (!result.open && old === token)
        await enqueue(() => {
          if (token === old) seal();
        });
    },
  };
}
