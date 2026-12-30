import { dueAlarms } from "../alarms.js";
import { request } from "./store.mjs";

// Shared by the global overlay and the desk. Don't depend on the calendar staying mounted.
export function createAlarmMonitor(store, call = request) {
  let snapshot = { status: "starting", queue: [] };
  const subscribers = new Set(),
    shown = new Set();
  function publish(changes) {
    snapshot = { ...snapshot, ...changes };
    for (const fn of subscribers) fn();
  }
  function add(items, status) {
    const keys = new Set(snapshot.queue.map((a) => a.key));
    const fresh = items.filter((a) => !keys.has(a.key) && !shown.has(a.key));
    publish({ status, queue: [...snapshot.queue, ...fresh] });
  }
  let running = false;
  const pending = new Set();
  async function acknowledge(key) {
    if (pending.has(key)) return;
    pending.add(key);
    try {
      await call(
        "dueAlarms",
        { data: { ack: key } },
        AbortSignal.timeout(5000),
      );
    } catch {
      publish({ status: "local" });
    } finally {
      pending.delete(key);
    }
  }
  async function check() {
    if (running) return;
    running = true;
    const now = Date.now();
    try {
      const result = await call("dueAlarms", {}, AbortSignal.timeout(5000));
      if (!Array.isArray(result.due)) throw Error("invalid");
      if (Number.isFinite(result.cleanedThrough))
        store.pruneAlarms(result.cleanedThrough);
      for (const item of result.due)
        if (shown.has(item.key)) void acknowledge(item.key);
      add(
        result.due.map((a) => ({
          ...a,
          key: a.key || a.id + ":" + Math.floor(now / 60000),
        })),
        "online",
      );
    } catch {
      // An older host can serve the rebuilt UI before the desktop process restarts.
      const items = store.get("alarms", []);
      const local = dueAlarms(items, now - 15 * 60000, now, new Set(shown));
      add(local, "local");
    } finally {
      running = false;
    }
  }
  return {
    snapshot: () => snapshot,
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    test(title, detail) {
      add(
        [{ id: "test", key: crypto.randomUUID(), title, detail, test: true }],
        snapshot.status,
      );
    },
    close() {
      const [a, ...queue] = snapshot.queue;
      if (!a) return;
      publish({ queue });
      if (a.test) return;
      shown.add(a.key);
      if (snapshot.status === "online") void acknowledge(a.key);
    },
    check,
    start() {
      let timer,
        stopped = false;
      function tick() {
        if (stopped) return;
        clearTimeout(timer);
        void check();
        timer = setTimeout(tick, Math.min(15000, 60100 - (Date.now() % 60000)));
      }
      const unsubscribe = store.subscribe(() => {
        if (store.status === "ready") tick();
      });
      timer = setTimeout(tick, 0);
      window.addEventListener("focus", tick);
      window.addEventListener("pageshow", tick);
      document.addEventListener("visibilitychange", tick);
      return () => {
        stopped = true;
        unsubscribe();
        clearTimeout(timer);
        window.removeEventListener("focus", tick);
        window.removeEventListener("pageshow", tick);
        document.removeEventListener("visibilitychange", tick);
      };
    },
  };
}
