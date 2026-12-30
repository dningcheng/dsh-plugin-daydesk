import { WebSocketServer } from "ws";
import { networkInterfaces } from "node:os";
import { once } from "node:events";
import { createServer } from "node:http";
const local = "127.0.0.1";
const privateIP = (ip) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
function interfaces() {
  return Object.entries(networkInterfaces()).flatMap(([name, rows]) =>
    rows
      .filter((x) => x.family === "IPv4" && !x.internal && privateIP(x.address))
      .map((x) => ({ name, ip: x.address })),
  );
}
function fail(reason) {
  throw Object.assign(Error(reason), { reason });
}
export function normalizeEndpoint(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 256)
    fail("endpoint");
  const path = "/" + raw.trim().replace(/^\/+/, "");
  if (
    /[?#\\\s\x00-\x1f]/.test(path) ||
    path.includes("://") ||
    path.includes("%") ||
    path.split("/").some((s) => s === "." || s === "..")
  )
    fail("endpoint");
  return new URL(path, "http://localhost").pathname;
}
export function listener() {
  let current = null,
    sequence = 0,
    events = [],
    disposed = false;
  const log = (type, peer, text = "") => {
    events.push({
      id: ++sequence,
      at: Date.now(),
      type,
      peer,
      text: text.length > 2048 ? text.slice(0, 2048) + "…" : text,
    });
    if (events.length > 100) events.shift();
  };
  function stop() {
    const s = current;
    current = null;
    if (!s) return;
    for (const ws of s.wss.clients) ws.terminate();
    s.wss.close();
    for (const server of s.servers) {
      server.close();
      server.closeAllConnections();
    }
    log("stop", "");
  }
  function clear() {
    stop();
    events = [];
  }
  async function start({ ip = local, port, endpoint, echo = false }) {
    if (current) fail("running");
    if (
      !Number.isInteger(port) ||
      port < 0 ||
      port > 65535 ||
      (port > 0 && port < 1024)
    )
      fail("port");
    const route = normalizeEndpoint(endpoint);
    if (ip !== local && !interfaces().some((x) => x.ip === ip))
      fail("interface");
    const s = {
      servers: [],
      addresses: [],
      echo: echo === true,
      wss: new WebSocketServer({
        noServer: true,
        maxPayload: 1024 * 1024,
        perMessageDeflate: false,
      }),
    };
    current = s;
    events = [];
    s.wss.on("connection", (ws, req) => {
      const peer = req.socket.remoteAddress + ":" + req.socket.remotePort;
      log("join", peer);
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        if (current === s) log("leave", peer);
      });
      ws.on("message", (data, binary) => {
        if (current !== s) return;
        log(
          "in",
          peer,
          binary
            ? `[Binary · ${data.length} B]`
            : data.subarray(0, 8192).toString(),
        );
        if (s.echo && ws.readyState === 1 && ws.bufferedAmount < 1048576)
          ws.send(data, { binary });
      });
    });
    try {
      for (const host of new Set([local, ip])) {
        const http = createServer((req, res) => {
          res.writeHead(426, { Connection: "close" });
          res.end();
        });
        s.servers.push(http);
        http.maxConnections = 48;
        http.headersTimeout = 10000;
        http.on("upgrade", (req, socket, head) => {
          const remote = socket.remoteAddress || "";
          if (
            current !== s ||
            req.url.split("?")[0] !== route ||
            s.wss.clients.size >= 32 ||
            !(remote === local || privateIP(remote))
          ) {
            socket.destroy();
            return;
          }
          s.wss.handleUpgrade(req, socket, head, (ws) =>
            s.wss.emit("connection", ws, req),
          );
        });
        http.listen(port, host);
        await once(http, "listening");
        if (current !== s || disposed) {
          http.close();
          fail("stopped");
        }
        http.on("error", () => {
          if (current === s) stop();
        });
        port = http.address().port;
        s.addresses.push(`ws://${host}:${port}${route}`);
      }
      log("start", "");
    } catch (e) {
      stop();
      fail(e.code === "EADDRINUSE" ? "occupied" : "listen");
    }
  }
  async function run(input = {}) {
    if (disposed) fail("stopped");
    const { op, text, after = 0 } = input;
    if (op === "start") await start(input);
    else if (op === "stop") stop();
    else if (op === "clear") events = [];
    else if (op === "send") {
      if (!current?.wss.clients.size) fail("noClients");
      if (
        typeof text !== "string" ||
        !text ||
        Buffer.byteLength(text) > 1048576
      )
        fail("message");
      let count = 0;
      for (const ws of current.wss.clients)
        if (ws.readyState === 1 && ws.bufferedAmount < 1048576) {
          ws.send(text);
          count++;
        }
      if (!count) fail("noClients");
      log("out", String(count), text);
    } else if (op !== "status") fail("invalid");
    return {
      addresses: current?.addresses || [],
      echo: current?.echo || false,
      clients: current?.wss.clients.size || 0,
      interfaces: interfaces(),
      events: events.filter((e) => e.id > after),
      cursor: sequence,
    };
  }
  return {
    run,
    clear,
    dispose() {
      disposed = true;
      clear();
    },
  };
}
