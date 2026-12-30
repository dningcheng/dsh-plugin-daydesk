// Run after npm run build, with React, ReactDOM and jsdom provided by the host checkout.
const paths = [
  process.env.DSH_WEB_ROOT || "../deepseek-harness/apps/web",
  "../deepseek-harness",
];
const load = (p) => require(require.resolve(p, { paths })),
  assert = require("node:assert/strict");
const { window } = new (load("jsdom").JSDOM)('<div id="root"></div>', {
  url: "http://localhost/",
});
Object.assign(global, {
  window,
  document: window.document,
  location: window.location,
  MutationObserver: window.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.assign(window.HTMLDialogElement.prototype, {
  showModal() {
    assert(this.isConnected);
    this.open = true;
  },
  close() {
    this.open = false;
  },
});
window.HTMLElement.prototype.setPointerCapture = () => {};
window.confirm = () => true;
const React = load("react"),
  { act, createElement: h } = React,
  root = load("react-dom/client").createRoot(document.querySelector("#root"));
let slots = {},
  plugin,
  stop,
  opens = 0,
  locks = 0,
  ws,
  go,
  respond;
global.WebSocket = class {
  constructor() {
    ws = this;
  }
  close() {
    this.closed = true;
  }
};
window.__ModuleLoader__ = { load: (m) => (plugin = m.factory(load)) };
require("../client.js");
const locale = { active: "zh" };
plugin.apply({
  layout: { selectPanel: (id) => go(id) },
  effect: (f) => (stop = f()),
  locale: {
    getLocale: () => locale,
    getSnapshot: () => locale,
    subscribe: () => () => {},
  },
  slots: {
    inject: (n, f) => f(),
    register: (o, p) => {
      slots[o.id || o.name] = p;
    },
  },
});
global.fetch = async (u, o) => {
  if (o.body instanceof Blob)
    return new Promise((resolve) => {
      respond = () =>
        resolve(
          Response.json({
            status: "200 OK",
            ok: true,
            raw: "background-result",
            headers: "",
            size: 17,
          }),
        );
    });
  const m = JSON.parse(o.body);
  if (m.action === "open") opens++;
  if (m.action === "lock") locks++;
  return {
    ok: true,
    json: async () => ({
      token: "mock",
      open: true,
      data: {},
      dir: "/demo",
      days: {},
      due: [],
    }),
  };
};
function Shell() {
  const [panel, set] = React.useState(null);
  go = set;
  return h(
    React.Fragment,
    null,
    h(
      "main",
      null,
      panel === "daydesk" ? h(slots.main) : h("input", { id: "chat" }),
    ),
    h("div", null, h(slots["daydesk.resident"]), h(slots["daydesk.alarms"])),
  );
}
const q = (s) => document.querySelector(s),
  click = (sel) => act(async () => q(sel).click()),
  input = async (s, v) =>
    act(async () => {
      const el = q(s);
      Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        "value",
      ).set.call(el, v);
      el.dispatchEvent(new window.Event("input", { bubbles: true }));
    }),
  nav = (id) => act(async () => go(id)),
  event = (s, type, options = {}) =>
    act(async () =>
      q(s).dispatchEvent(
        Object.assign(
          new window.MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          { pointerId: 1, isPrimary: true },
        ),
      ),
    );
(async () => {
  const tray = ".wdTrayTab",
    mini = '[title="收起到托盘"]';
  await act(async () => root.render(h(Shell)));
  assert(!q(tray));
  assert.equal(opens, 0);
  await nav("daydesk");
  assert(q(".wdPanel"));
  assert.equal(q(mini).textContent, "收起");
  await click('[title="下月"]');
  const month = q(".wdNav strong").textContent;
  await click(".wdCell");
  const journal = "dialog .wjNew textarea";
  await input(journal, "unsaved");
  const original = q(journal);
  original.scrollTop = 42;
  original.dispatchEvent(new window.Event("scroll"));
  await click("dialog " + mini);
  original.scrollTop = 0;
  assert(q("#chat") && q(tray) && !q("dialog"));
  assert(!original.closest("dialog").open);
  await event(tray, "pointerdown", { clientY: 100 });
  await event(tray, "pointermove", { clientY: 160 });
  await event(tray, "lostpointercapture");
  await event(tray, "click", { detail: 1 });
  assert.equal(q(".wdTray").style.top, "152px");
  await click(tray);
  assert.equal(q(journal), original);
  assert.equal(original.scrollTop, 42);
  assert(q("dialog[open]"));
  assert.equal(q(journal).value, "unsaved");
  assert.equal(q(".wdNav strong").textContent, month);
  await input(journal, "");
  await click('dialog [title="关闭"]');
  await click('[title="定时提醒"]');
  await input(".waInfo input", "draft");
  await nav("other");
  assert(q(tray));
  await nav("daydesk");
  assert.equal(q(".waInfo input").value, "draft");
  await click('dialog [title="关闭"]');
  await click(".wdTabs button:last-child");
  await click(".wdPortal button:nth-child(7)");
  await click(".wc-pad button:nth-child(5)");
  await click(".wc-pad button:nth-child(11)");
  assert.equal(q(".wc output").textContent, "3");
  await input(".wc-display input", "200-15%");
  assert.equal(q(".wc output").textContent, "170");
  await click(".wc-pad .primary");
  assert.equal(q(".wc-display input").value, "170");
  await click(".wc-history button.grow");
  assert.equal(q(".wc-display input").value, "200-15%");
  await click(".wc-quick button:last-child");
  await input(".wc-quick label:first-child input", "100");
  await input(".wc-quick label:last-child input", "3");
  assert.equal(q(".wc-answer b").textContent, "33.33");
  await click(".wdTabs button:last-child");
  await click(".wdPortal button:nth-child(6)");
  await input('.wh textarea[aria-label="原文"]', "abc");
  assert.equal(q(".wh code").textContent, "900150983cd24fb0d6963f7d28e17f72");
  await click(".wh .primary");
  assert.match(q(".wh textarea[readonly]").value, /^[a-zA-Z0-9]{32}$/);
  await click(".wdTabs button:last-child");
  await click(".wdPortal button");
  const url = '[aria-label="请求地址"]';
  await input(url, "https://example.org/test");
  await click(".wa section .primary");
  await nav(null);
  await act(async () => respond());
  await click(tray);
  assert.equal(q(url).value, "https://example.org/test");
  assert(q(".wa").textContent.includes("background-result"));
  await click(".wdTabs button:last-child");
  await click(".wdPortal button:nth-child(4)");
  await input('[aria-label="WebSocket 地址"]', "wss://example.org/ws");
  await click(".wsDesk .primary");
  await act(async () => ws.onopen());
  await click(mini);
  assert(!ws.closed);
  await act(async () => ws.onmessage({ data: "from-background" }));
  await click(tray);
  assert(q(".wsDesk").textContent.includes("from-background"));
  assert.equal(opens, 1);
  await click(mini);
  await event(tray, "contextmenu");
  await click(".wdTrayMenu button:nth-child(2)");
  assert(ws.closed);
  assert.equal(locks, 1);
  await click(tray);
  assert(q(".wdGate"));
  await click(mini);
  await event(tray, "contextmenu");
  await click(".wdTrayMenu button:last-child");
  assert(!q(tray));
  assert(q("#chat"));
  await nav("daydesk");
  assert.equal(opens, 2);
  assert(!q(".wsDesk"));
  assert(q(".wdCal"));
  await act(async () => root.unmount());
  stop();
  console.log("Tray integration passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
