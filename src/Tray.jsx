import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { CalendarCheck, LockKeyhole, X, Maximize2 } from "lucide-react";
import "./tray.css";

export const DeskWindow = createContext(null);
export function Minimize({ showLabel = false }) {
  const { minimize, t } = useContext(DeskWindow);
  const name = t("收起到托盘", "Minimize to tray");
  return (
    <button type="button" title={name} aria-label={name} onClick={minimize}>
      {showLabel && t("收起", "Minimize")}
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v11m-5-5 5 5 5-5" />
        <path d="M3 14v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />
      </svg>
    </button>
  );
}

// Main is a replaceable slot. Keep React's portal target stable across slot changes.
export function createDock() {
  const listeners = new Set();
  let current = null;
  // Capture before React detaches the main slot. A detached scrollport can report zero.
  const offsets = new WeakMap();
  function remember(e) {
    const el = e.target;
    if (el.scrollTop || el.scrollLeft)
      offsets.set(el, [el.scrollLeft, el.scrollTop]);
    else offsets.delete(el);
  }
  function mount(node) {
    current?.removeEventListener("scroll", remember, true);
    node?.addEventListener("scroll", remember, true);
    current = node;
    for (const fn of listeners) fn();
  }
  return {
    restoreScroll(root) {
      for (const el of root.querySelectorAll("*")) {
        const offset = offsets.get(el);
        if (!offset) continue;
        el.scrollLeft = offset[0];
        el.scrollTop = offset[1];
      }
    },
    snapshot: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    Slot() {
      return (
        <div
          ref={mount}
          style={{
            display: "flex",
            flex: "1",
            minWidth: 0,
            minHeight: 0,
            flexDirection: "column",
          }}
        />
      );
    },
  };
}

const clamp = (y) => Math.max(52, Math.min(y, window.innerHeight - 54));
function Tray({ store, t, restore, quit, position }) {
  useSyncExternalStore(store.subscribe, store.snapshot);
  const [y, move] = useState(() => clamp(position.current)),
    [menu, show] = useState(false),
    [busy, wait] = useState(false);
  const root = useRef(null),
    drag = useRef(null),
    moved = useRef(false);
  const locked = store.status === "locked";
  useEffect(() => {
    const resize = () => move(clamp(position.current));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [position]);
  useEffect(() => {
    if (!menu) return;
    const outside = (e) => {
      if (!root.current?.contains(e.target)) show(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") show(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [menu]);
  async function finish(close) {
    if (
      !locked &&
      !window.confirm(
        t(
          "将关闭工具连接并清除未确认的输入，是否继续？",
          "Disconnect tools and discard unconfirmed input?",
        ),
      )
    )
      return;
    wait(true);
    try {
      if (!locked) {
        await store.flush();
        await store.lock();
      }
      show(false);
      if (close) quit();
    } catch {
      window.alert(
        t(
          "操作失败，请还原工作空间检查保存状态。",
          "Action failed. Restore the workspace to check storage.",
        ),
      );
    } finally {
      wait(false);
    }
  }
  const label = t("还原工作空间", "Restore workspace");
  return (
    <div
      ref={root}
      className="wdTray"
      style={{ top: y }}
      onContextMenu={(e) => {
        e.preventDefault();
        show(true);
      }}
    >
      <button
        className="wdTrayTab"
        disabled={busy}
        aria-label={label}
        title={t(
          "单击还原 · 上下拖动 · 右键更多",
          "Click to restore · Drag vertically · Right-click for options",
        )}
        aria-expanded={menu}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          show(false);
          moved.current = false;
          drag.current = { id: e.pointerId, start: e.clientY, y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dy = e.clientY - d.start;
          if (!moved.current && Math.abs(dy) < 4) return;
          moved.current = true;
          position.current = clamp(d.y + dy);
          move(position.current);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ContextMenu") {
            e.preventDefault();
            show(true);
          }
        }}
        onClick={(e) => {
          if (!e.detail || !moved.current) restore();
          moved.current = false;
        }}
      >
        {locked ? <LockKeyhole /> : <CalendarCheck />}
        <span>{t("工作空间", "Workspace")}</span>
      </button>
      {menu && (
        <div
          className="wdTrayMenu"
          style={{ top: Math.min(0, window.innerHeight - y - 150) }}
        >
          <button disabled={busy} onClick={restore}>
            <Maximize2 />
            {label}
          </button>
          <button
            disabled={busy || locked || store.status === "loading"}
            onClick={() => finish(false)}
          >
            <LockKeyhole />
            {locked
              ? t("已锁定", "Locked")
              : t("锁定工作空间", "Lock workspace")}
          </button>
          <button
            disabled={busy || store.status === "loading"}
            onClick={() => finish(true)}
          >
            <X />
            {t("完全关闭工作空间", "Close workspace")}
          </button>
        </div>
      )}
    </div>
  );
}

export function Resident({ dock, store, layout, id, t, styles, children }) {
  const host = useSyncExternalStore(dock.subscribe, dock.snapshot);
  const [container, keep] = useState(null),
    position = useRef(92);
  useLayoutEffect(() => {
    if (host && !container) {
      const node = document.createElement("div");
      node.className = "wdResident";
      keep(node);
      return;
    }
    if (!host || !container) return;
    host.appendChild(container);
    return () => container.remove();
  }, [host, container]);
  useEffect(() => {
    if (host && container) dock.restoreScroll(container);
  }, [dock, host, container]);
  if (!container) return null;
  const minimize = () => layout.selectPanel(null);
  return (
    <>
      <style>{styles}</style>
      {createPortal(
        <DeskWindow.Provider value={{ visible: !!host, minimize, t }}>
          {children}
        </DeskWindow.Provider>,
        container,
      )}
      {!host && (
        <Tray
          {...{ t, store, position }}
          restore={() => layout.selectPanel(id)}
          quit={() => keep(null)}
        />
      )}
    </>
  );
}
