import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  Search,
  Trash2,
  Send,
  Copy,
  History,
  Unplug,
  Plug,
  ArrowDownLeft,
  ArrowUpRight,
  Radio,
  Save,
} from "lucide-react";
import { channel, endpoint, historyAddress, remember } from "./socket.mjs";
import { formatJson } from "./json-codec.mjs";
import "./socket.css";

export default function SocketTool({ store, t, visible }) {
  const [history, setHistory] = useState(() => store.get("websocket", [])),
    [query, filter] = useState(""),
    [address, setAddress] = useState(""),
    [name, rename] = useState(""),
    [phase, setPhase] = useState("idle"),
    [events, update] = useState([]),
    [message, compose] = useState(""),
    [notice, hint] = useState(""),
    [auto, setAuto] = useState(false),
    [follow, track] = useState(true),
    [saveHistory, enable] = useState(true),
    [deleting, ask] = useState(null);
  const ref = useRef(null),
    log = useRef(null),
    drafts = useRef(new Map()),
    seq = useRef(0);
  const active = phase !== "idle",
    ready = phase === "open";
  const statuses = {
    idle: t("未连接", "Disconnected"),
    connecting: t("连接中…", "Connecting…"),
    open: t("已连接", "Connected"),
    waiting: t("等待重连", "Retry pending"),
    retrying: t("重连中…", "Reconnecting…"),
  };
  function append(kind, text) {
    const row = {
      kind,
      truncated: text.length > 65536,
      id: ++seq.current,
      time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
      text:
        text.length > 65536
          ? text.slice(0, 65536) + t("…（已截断）", "… (truncated)")
          : text,
    };
    update((prev) => [...prev.slice(-199), row]);
  }
  function receive(kind, data) {
    if (kind === "waiting") {
      setPhase("waiting");
      append("info", t(`${data} 秒后自动重连`, `Retrying in ${data}s`));
      return;
    }
    if (kind === "retrying") {
      setPhase("retrying");
      append("info", statuses.retrying);
      return;
    }
    if (kind === "cancelled") {
      setPhase("idle");
      append("info", t("已取消自动重连", "Auto-reconnect cancelled"));
      return;
    }
    if (kind === "open") {
      setPhase("open");
      append("info", t("连接成功", "Connected") + ` · ${data} ms`);
      return;
    }
    if (kind === "in" || kind === "out") {
      append(kind, data);
      return;
    }
    if (kind === "binary") {
      append("in", t("二进制消息", "Binary frame") + ` · ${data} B`);
      return;
    }
    setPhase("idle");
    if (kind === "close") append("info", t("已断开", "Closed") + ` · ${data}`);
    else
      append(
        "error",
        kind === "timeout"
          ? t("连接超时（15 秒）", "Connection timed out (15s)")
          : t(
              "连接失败，请检查地址、网络、证书及服务的 Origin 限制。",
              "Connection failed. Check URL, network, TLS and origin policy.",
            ),
      );
  }
  function disconnect() {
    ref.current?.stop();
    setPhase("idle");
    append("info", t("已主动断开", "Disconnected by client"));
  }
  useLayoutEffect(() => () => ref.current?.stop(), []);
  useLayoutEffect(() => {
    if (!visible && active) disconnect();
  }, [visible, active]);
  useLayoutEffect(() => {
    if (visible && follow && log.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [visible, follow, events]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => hint(""), 3500);
    return () => clearTimeout(id);
  }, [notice]);
  function persist(next) {
    store.set("websocket", next);
    setHistory(next);
    ask(null);
  }
  function start(connect) {
    if (active || !visible) return;
    let url;
    try {
      url = endpoint(address, location.host);
    } catch {
      hint(
        t(
          "请输入有效的 ws:// 或 wss:// 地址，不含账号、密码或片段。",
          "Enter a valid ws:// or wss:// address without userinfo or fragments.",
        ),
      );
      return;
    }
    if (!connect || saveHistory) {
      persist(remember(history, historyAddress(url), name));
      filter("");
    }
    if (!connect) {
      hint(t("已保存地址，不含查询参数", "Saved without query parameters"));
      return;
    }
    hint("");
    update([]);
    setPhase("connecting");
    append("info", t("正在连接", "Connecting") + " · " + url.host);
    ref.current?.stop();
    ref.current = channel(receive);
    ref.current.setAutoReconnect(auto);
    try {
      ref.current.connect(url);
    } catch {
      receive("error");
    }
  }
  function send() {
    if (!ready || !message || !visible) return;
    try {
      ref.current.send(message);
      compose("");
      hint("");
    } catch (e) {
      hint(
        e.message === "limit"
          ? t(
              "单条消息上限 1 MiB，或发送队列已满",
              "Message exceeds 1 MiB or queue is full",
            )
          : t("消息发送失败", "Could not send"),
      );
    }
  }
  function switchAddress(next) {
    if (next === address) return;
    const cache = drafts.current;
    cache.delete(address);
    if (message) cache.set(address, message);
    if (cache.size > 10) cache.delete(cache.keys().next().value);
    compose(cache.get(next) || "");
    setAddress(next);
    update([]);
  }
  function select(item) {
    switchAddress(item.address);
    rename(item.name);
    ask(null);
    hint("");
    update([]);
  }
  const matches = history.filter((item) =>
    (item.name + " " + item.address)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="wsDesk">
      <aside>
        <strong className="row">
          <History />
          {t("历史地址", "History")} · {history.length}
        </strong>
        <label className="row wsSearch">
          <Search />
          <input
            type="search"
            placeholder={t("搜索名称或地址", "Search history")}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <div className="wsHistory">
          {!matches.length && (
            <p className="muted">
              {query
                ? t("没有匹配的地址", "No matching addresses")
                : t(
                    "连接或保存后，地址会显示在这里。",
                    "Connect or save to add an address.",
                  )}
            </p>
          )}
          {matches.map((item) => (
            <div className="row wsItem" key={item.address}>
              <button
                disabled={active}
                title={item.address}
                aria-pressed={item.address === address.trim().split("?")[0]}
                onClick={() => select(item)}
              >
                <b>{item.name || item.address.split("/")[2]}</b>
                <small>{item.address}</small>
              </button>
              {deleting === item.address ? (
                <button
                  className="wsDanger"
                  onBlur={() => ask(null)}
                  onClick={() =>
                    persist(history.filter((x) => x.address !== item.address))
                  }
                >
                  {t("确认", "Delete")}
                </button>
              ) : (
                <button
                  title={t("删除地址", "Remove address")}
                  onClick={() => ask(item.address)}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
        </div>
        <small className="muted">
          {t(
            "保留最近 100 个地址，不保存查询参数和消息。",
            "Last 100 addresses. Queries and messages are not saved.",
          )}
        </small>
      </aside>
      <section>
        <div className="row wsConnect">
          <input
            disabled={active}
            value={name}
            placeholder={t("连接名称（选填）", "Name (optional)")}
            onChange={(e) => rename(e.target.value)}
          />
          <input
            className="grow"
            disabled={active}
            autoComplete="off"
            spellCheck={false}
            placeholder="wss://example.com/socket"
            aria-label={t("WebSocket 地址", "WebSocket URL")}
            value={address}
            onChange={(e) => switchAddress(e.target.value)}
          />
          <button
            type="button"
            disabled={active || !address.trim()}
            title={t("保存地址", "Save address")}
            onClick={() => start(false)}
          >
            <Save />
            {t("保存", "Save")}
          </button>
          {active ? (
            <button
              key="disconnect"
              type="button"
              className="wsDanger"
              onClick={disconnect}
            >
              <Unplug />
              {ready ? t("断开", "Disconnect") : t("取消", "Cancel")}
            </button>
          ) : (
            <button
              key="connect"
              type="button"
              onClick={() => start(true)}
              disabled={!address.trim()}
              className="primary"
            >
              <Plug />
              {t("连接", "Connect")}
            </button>
          )}
        </div>
        <div className="row wsOptions">
          <b data-state={phase} role="status">
            {statuses[phase]}
          </b>
          <label>
            <input
              type="checkbox"
              disabled={active}
              checked={saveHistory}
              onChange={(e) => enable(e.target.checked)}
            />
            {t("连接时记住地址", "Remember on connect")}
          </label>
          <small className="muted">
            {t(
              "路径为明文，请勿包含密钥",
              "Do not include secrets in the path",
            )}
          </small>
        </div>
        <div className="wsStream">
          <div className="row wsBar">
            <strong className="grow">
              {t("消息记录", "Messages")} · {events.length}/200
            </strong>
            <label
              title={t(
                "仅在被动断线时重连，手动断开后需重新点击连接",
                "Reconnect only after a dropped connection",
              )}
            >
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => {
                  setAuto(e.target.checked);
                  ref.current?.setAutoReconnect(e.target.checked);
                }}
              />
              {t("自动重连", "Auto-reconnect")}
            </label>
            <label>
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => track(e.target.checked)}
              />
              {t("自动滚动", "Auto-scroll")}
            </label>
            <button disabled={!events.length} onClick={() => update([])}>
              {t("清空", "Clear")}
            </button>
          </div>
          <div ref={log} role="log" className="wsLog">
            {!events.length && (
              <div className="wsQuiet">
                <Radio />
                {t("连接后在这里查看收发消息", "Connect to view traffic here")}
              </div>
            )}
            {events.map((row) => (
              <div className="wsEvent" key={row.id} data-kind={row.kind}>
                <time>{row.time}</time>
                <b>
                  {row.kind === "in" ? (
                    <ArrowDownLeft aria-label={t("收到", "Received")} />
                  ) : row.kind === "out" ? (
                    <ArrowUpRight aria-label={t("发出", "Sent")} />
                  ) : (
                    "·"
                  )}
                </b>
                <pre>{row.text}</pre>
                <button
                  title={
                    row.truncated
                      ? t("仅复制预览", "Copy preview only")
                      : t("复制消息", "Copy message")
                  }
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(row.text);
                      hint(
                        row.truncated
                          ? t(
                              "仅复制了截断预览",
                              "Copied truncated preview only",
                            )
                          : t("已复制", "Copied"),
                      );
                    } catch {
                      hint(t("复制失败", "Copy failed"));
                    }
                  }}
                >
                  <Copy />
                </button>
              </div>
            ))}
          </div>
        </div>
        <textarea
          aria-label={t("待发送消息", "Message")}
          placeholder={t(
            "输入文本或 JSON，⌘ / Ctrl + Enter 发送",
            "Text or JSON · Ctrl / Cmd + Enter to send",
          )}
          spellCheck={false}
          value={message}
          onChange={(e) => compose(e.target.value)}
          onKeyDown={(e) => {
            if (
              (e.ctrlKey || e.metaKey) &&
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              !e.repeat
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="row wsActions">
          <button
            disabled={!message}
            onClick={() => {
              try {
                compose(formatJson(message));
              } catch {
                hint(
                  t(
                    "JSON 格式错误，已保留原文",
                    "Invalid JSON. Original kept.",
                  ),
                );
              }
            }}
          >
            {t("格式化 JSON", "Format JSON")}
          </button>
          <small role="status" className="grow muted">
            {notice || t("离开工具会断开连接", "Leaving this tool disconnects")}
          </small>
          <button
            className="primary"
            disabled={!ready || !message}
            onClick={send}
          >
            <Send />
            {t("发送", "Send")}
          </button>
        </div>
      </section>
    </div>
  );
}
