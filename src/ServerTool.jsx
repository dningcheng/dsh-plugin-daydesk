import React, { useState, useRef, useEffect } from "react";
import { Server, Copy, Play, Square, Send, Users } from "lucide-react";
import "./server.css";
const local = "127.0.0.1";
export default function ServerTool({ store, visible, t }) {
  const [endpoint, path] = useState("/ws"),
    [port, number] = useState("5200"),
    [ip, bind] = useState(local),
    [echo, toggle] = useState(false),
    [state, set] = useState(null),
    [rows, log] = useState([]),
    [message, edit] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [copied, mark] = useState("");
  const cursor = useRef(0),
    id = useRef(0),
    list = useRef(null),
    action = useRef(false);
  const running = !!state?.addresses.length,
    disabled = running || busy || !state;
  const labels = {
    start: t("服务已启动", "Started"),
    stop: t("服务已停止", "Stopped"),
    join: t("接入", "Joined"),
    leave: t("断开", "Left"),
    in: t("收到", "Received"),
    out: t("广播", "Broadcast"),
  };
  async function run(op) {
    if (action.current) return;
    const current = ++id.current;
    if (op !== "status") {
      action.current = true;
      wait(true);
      warn("");
    }
    try {
      const result = await store.wsServer({
        op,
        after: cursor.current,
        ...(op === "start"
          ? { endpoint, port: port.trim() ? Number(port) : -1, ip, echo }
          : op === "send"
            ? { text: message }
            : {}),
      });
      if (id.current !== current) return;
      if (result.addresses.length) {
        const url = new URL(result.addresses.at(-1));
        bind(url.hostname);
        path(decodeURIComponent(url.pathname));
        number(url.port);
        toggle(result.echo);
      }
      set(result);
      cursor.current = result.cursor;
      if (op === "start" || op === "clear") log(result.events);
      else if (result.events.length)
        log((prev) => [...prev, ...result.events].slice(-100));
      if (op === "send") edit("");
      if (op === "status")
        warn((old) => (old === "offline" || old === "conflict" ? "" : old));
    } catch (e) {
      if (id.current === current) warn(e.message);
    } finally {
      if (op !== "status") {
        action.current = false;
        wait(false);
      }
    }
  }
  useEffect(() => {
    if (!visible) return;
    let done = false,
      timer;
    async function refresh() {
      await run("status");
      if (!done) timer = setTimeout(refresh, 1000);
    }
    refresh();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [visible, store]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [rows]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => mark(""), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const errors = {
    endpoint: t(
      "请输入端点路径，例如 /ws，不含查询参数和空格",
      "Use a path such as /ws without spaces or query parameters",
    ),
    port: t(
      "端口范围 1024–65535，填 0 可自动分配",
      "Use 1024–65535, or 0 for automatic assignment",
    ),
    occupied: t(
      "端口已占用，请换一个端口或填 0",
      "Port in use. Try another or enter 0.",
    ),
    interface: t(
      "网卡不可用，请重新选择",
      "Select an available network interface",
    ),
    noClients: t("没有可接收消息的客户端", "No available clients"),
    message: t("请输入不超过 1 MiB 的消息", "Enter a message up to 1 MiB"),
    conflict: t(
      "请完全退出并重启 DSH 以加载服务端功能",
      "Restart DSH to load server support",
    ),
    invalid: t("请重启 DSH 加载新版服务", "Restart DSH for server support"),
    copy: t("复制失败，请手动复制", "Copy failed. Copy manually."),
    listen: t(
      "监听失败，请检查端口及网卡",
      "Could not listen. Check port and interface.",
    ),
  };
  return (
    <div className="wsDesk wssDesk">
      <aside>
        <strong className="row">
          <Server />
          {t("WebSocket 服务", "WebSocket server")}
        </strong>
        <label>
          {t("端点路径", "Endpoint path")}
          <input
            value={endpoint}
            disabled={disabled}
            placeholder="/ws"
            onChange={(e) => path(e.target.value)}
          />
        </label>
        <label>
          {t("端口 · 0 自动分配", "Port · 0 for automatic")}
          <input
            type="number"
            min="0"
            max="65535"
            value={port}
            disabled={disabled}
            onChange={(e) => number(e.target.value)}
          />
        </label>
        <label>
          {t("访问范围", "Access")}
          <select
            value={ip}
            disabled={disabled}
            onChange={(e) => bind(e.target.value)}
          >
            <option value={local}>{t("仅本机", "Local only")}</option>
            {state?.interfaces.map((x) => (
              <option key={x.ip} value={x.ip}>
                {x.ip} · {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="wssEcho">
          <input
            type="checkbox"
            checked={running ? state.echo : echo}
            disabled={disabled}
            onChange={(e) => toggle(e.target.checked)}
          />
          {t("自动回显收到的消息", "Echo incoming messages")}
        </label>
        {ip !== local && (
          <small className="wssWarn">
            {t(
              "局域网连接无需密码，消息未加密。仅在可信网络中使用。",
              "No authentication or encryption. Use trusted networks only.",
            )}
          </small>
        )}
        <button
          className={running ? "wsDanger" : "primary"}
          disabled={busy || !state}
          onClick={() => run(running ? "stop" : "start")}
        >
          {running ? <Square /> : <Play />}
          {running
            ? t("停止服务", "Stop server")
            : t("启动服务", "Start server")}
        </button>
        <small className="muted">
          {t(
            "切换工具后继续运行，可用「WebSocket 调试」连接。锁定工作空间或退出 DSH 时停止。",
            "Keeps running across tools. Lock the workspace or quit DSH to stop.",
          )}
        </small>
      </aside>
      <section>
        <div className="row wsOptions">
          <b data-state={running ? "open" : "idle"}>
            {!state
              ? t("读取状态…", "Checking…")
              : running
                ? t("运行中", "Running")
                : t("未启动", "Stopped")}
          </b>
          <Users />
          {t("在线客户端", "Clients")} · {state?.clients || 0}
        </div>
        {error && (
          <div role="alert">
            {errors[error] ||
              t(
                "服务不可用，请检查 DSH 连接",
                "Server unavailable. Check DSH.",
              )}
          </div>
        )}
        {running ? (
          state.addresses.map((address, i) => (
            <div key={address} className="row wssAddress">
              <small>{i ? t("局域网", "LAN") : t("本机", "Local")}</small>
              <code className="grow">{address}</code>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(address);
                    mark(address);
                  } catch {
                    warn("copy");
                  }
                }}
              >
                <Copy />
                {copied === address
                  ? t("已复制", "Copied")
                  : t("复制地址", "Copy URL")}
              </button>
            </div>
          ))
        ) : (
          <div className="wssAddress muted">
            {t(
              "启动后将在此显示实际连接地址",
              "Connection URLs appear here after startup",
            )}
          </div>
        )}
        {state && ip === local && (
          <small className="muted">
            {!state.interfaces.length
              ? t(
                  "没有可用的局域网 IPv4 网卡，当前仅支持本机。",
                  "No private IPv4 interface. Local access only.",
                )
              : running
                ? t(
                    "仅本机可连。如需其他设备接入，请先停止服务，选择局域网 IP 后重新启动。",
                    "Local only. Stop, choose a LAN IP and restart for other devices.",
                  )
                : t(
                    "其他设备连接：在「访问范围」选择局域网 IP。",
                    "Choose a LAN IP for connections from other devices.",
                  )}
          </small>
        )}
        <div className="wsStream">
          <div className="row wsBar">
            <strong className="grow">
              {t("服务日志", "Activity")} · {rows.length}/100
            </strong>
            <button
              onClick={() => run("clear")}
              disabled={!rows.length || busy}
            >
              {t("清空", "Clear")}
            </button>
          </div>
          <div className="wsLog" ref={list} role="log">
            {!rows.length && (
              <div className="wsQuiet">
                <Server />
                {t("暂无连接与消息", "No activity yet")}
              </div>
            )}
            {rows.map((row) => (
              <div className="wsEvent" key={row.id} data-kind={row.type}>
                <time>{new Date(row.at).toLocaleTimeString("en-GB")}</time>
                <b>{labels[row.type]}</b>
                <pre>
                  {row.peer} {row.text}
                </pre>
              </div>
            ))}
          </div>
        </div>
        <textarea
          value={message}
          disabled={busy}
          placeholder={t(
            "向所有在线客户端发送文本或 JSON",
            "Broadcast text or JSON to all clients",
          )}
          onChange={(e) => edit(e.target.value)}
        />
        <div className="row">
          <small className="grow muted">
            {t(
              "仅保留最近 100 条，长消息显示预览",
              "Last 100 events; long messages are truncated",
            )}
          </small>
          <button
            className="primary"
            disabled={!state?.clients || busy || !message}
            onClick={() => run("send")}
          >
            <Send />
            {t("广播消息", "Broadcast")}
          </button>
        </div>
      </section>
    </div>
  );
}
