import { snapshot } from "./request.mjs";

export function endpoint(value, host) {
  if (!/^wss?:\/\//i.test(value.trim()) || value.includes("#"))
    throw Error("url");
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw Error("url");
  }
  if (url.username || url.password || url.host === host) throw Error("url");
  return url;
}
export function historyAddress(url) {
  // Apply the API client's path redaction rules. Never write query strings.
  const http = new URL(url.href.replace(/^ws/, "http"));
  const saved = snapshot({ url: http.href, path: true }).url;
  return saved.replace(/^http/, "ws");
}
export function remember(list, address, name) {
  const old = list.find((item) => item.address === address);
  return [
    { address, name: name.trim() || old?.name || "", time: Date.now() },
    ...list.filter((x) => x.address !== address),
  ].slice(0, 100);
}
export function channel(onEvent, Socket = WebSocket, timeout = 15000) {
  let socket = null,
    timer,
    retryTimer,
    target,
    auto = false,
    established = false,
    retryCount = 0;
  function setAutoReconnect(enabled) {
    auto = enabled;
    if (
      !auto &&
      (retryTimer != null || (retryCount && socket?.readyState === 0))
    ) {
      stop();
      onEvent("cancelled");
    }
  }
  function lost(kind, detail) {
    release();
    onEvent(kind, detail);
    if (!target || !auto || !established) {
      target = null;
      return;
    }
    const delay = Math.min(30, 2 ** Math.min(5, retryCount++));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!target || !auto) return;
      onEvent("retrying");
      try {
        dial();
      } catch {
        lost("error");
      }
    }, delay * 1000);
    onEvent("waiting", delay);
  }
  function stop() {
    target = null;
    established = false;
    retryCount = 0;
    clearTimeout(retryTimer);
    retryTimer = null;
    release();
  }
  function release() {
    const old = socket;
    socket = null;
    clearTimeout(timer);
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      old.close();
    }
  }
  function connect(url) {
    stop();
    target = url.href;
    dial();
  }
  function dial() {
    const start = performance.now();
    const ws = new Socket(target);
    socket = ws;
    ws.binaryType = "arraybuffer";
    timer = setTimeout(() => {
      if (socket === ws) {
        lost("timeout");
      }
    }, timeout);
    ws.onopen = () => {
      if (socket !== ws) return;
      clearTimeout(timer);
      established = true;
      retryCount = 0;
      onEvent("open", Math.round(performance.now() - start));
    };
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      if (typeof e.data === "string") onEvent("in", e.data);
      else onEvent("binary", e.data.byteLength);
    };
    ws.onerror = () => {
      if (socket === ws) {
        lost("error");
      }
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      lost("close", `${e.code} ${e.reason}`.trim());
    };
  }
  function send(text) {
    if (socket?.readyState !== 1) throw Error("closed");
    if (
      socket.bufferedAmount > 1048576 ||
      new TextEncoder().encode(text).length > 1048576
    )
      throw Error("limit");
    socket.send(text);
    onEvent("out", text);
  }
  return { connect, send, stop, setAutoReconnect };
}
