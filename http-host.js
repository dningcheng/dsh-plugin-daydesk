import { limit, readResult } from "./http.js";
import { BlockList, isIP } from "node:net";
import { lookup } from "node:dns/promises";
import { request as http } from "node:http";
import { request as https } from "node:https";
import { Readable } from "node:stream";
import { createGunzip, createBrotliDecompress, createInflate } from "node:zlib";
const unsupported =
  /^(?:host|connection|transfer-encoding|content-length|upgrade|keep-alive|expect|te|trailer|cookie2?|origin|referer|accept-encoding|forwarded|(?:proxy-|sec-|x-forwarded-|x-daydesk).*)$/i;
const restricted = new BlockList();
restricted.addSubnet("169.254.0.0", 16);
restricted.addAddress("0.0.0.0");
restricted.addSubnet("fe80::", 10, "ipv6");
restricted.addAddress("::", "ipv6");
restricted.addAddress("fd00:ec2::254", "ipv6");
function allowed(address) {
  return !restricted.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}
function resolveHost(name, options, cb) {
  lookup(name, { all: true, verbatim: false }).then((records) => {
    if (!records.length || records.some((r) => !allowed(r.address)))
      return cb(Object.assign(Error(), { code: "EDEST" }));
    if (options.all) cb(null, records);
    else cb(null, records[0].address, records[0].family);
  }, cb);
}
async function execute(url, method, headers, body, signal) {
  const send = url.protocol === "https:" ? https : http;
  const result = await new Promise((resolve, reject) => {
    const req = send(
      url,
      {
        method,
        headers: Object.fromEntries(headers),
        lookup: resolveHost,
        signal,
        agent: false,
      },
      resolve,
    );
    req.once("upgrade", (_, socket) => {
      socket.destroy();
      reject(Error("Unexpected HTTP upgrade"));
    });
    req.once("error", reject);
    req.end(body);
  });
  const code = result.statusCode,
    responseHeaders = new Headers();
  for (const [name, value] of Object.entries(result.headers))
    if (name !== "set-cookie" && name !== "set-cookie2")
      responseHeaders.set(name, value);
  let stream = result;
  if (method !== "HEAD" && ![204, 304].includes(code)) {
    const unzip = {
      gzip: createGunzip,
      br: createBrotliDecompress,
      deflate: createInflate,
    }[responseHeaders.get("content-encoding")];
    if (
      typeof unzip === "function" &&
      ["gzip", "br", "deflate"].includes(
        responseHeaders.get("content-encoding"),
      )
    ) {
      stream = unzip();
      result.on("error", (e) => stream.destroy(e));
      result.pipe(stream);
    }
  }
  try {
    return await readResult({
      ok: code >= 200 && code < 300,
      status: code,
      statusText: result.statusMessage,
      headers: responseHeaders,
      body: Readable.toWeb(stream),
    });
  } finally {
    stream.destroy();
    result.destroy();
  }
}
export async function hostRequest(buffer, db, signal, host) {
  const length = buffer.length >= 4 ? buffer.readUInt32BE(0) : 0;
  if (!length || length > 65536 || length + 4 > buffer.length)
    return { error: "httpInvalid" };
  const meta = JSON.parse(buffer.toString("utf8", 4, 4 + length));
  const session = db.httpSignal(meta.token);
  if (!session) return { error: "locked" };
  const body = buffer.subarray(4 + length);
  if (body.length > limit) return { error: "httpLarge" };
  const { method } = meta;
  if (
    !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(
      method,
    ) ||
    (["GET", "HEAD"].includes(method) && body.length)
  )
    return { error: "httpInvalid" };
  let url, headers;
  try {
    url = new URL(meta.url);
    headers = new Headers(meta.headers);
  } catch {
    return { error: "httpInvalid" };
  }
  const addr = url.hostname.replace(/^\[|\]$/g, "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.host === host ||
    (isIP(addr) && !allowed(addr))
  )
    return { error: "httpTarget" };
  for (const key of [...headers.keys()])
    if (unsupported.test(key)) headers.delete(key);
  headers.set("accept-encoding", "identity");
  if (body.length || ["POST", "PUT", "PATCH"].includes(method))
    headers.set("content-length", String(body.length));
  const abort = AbortSignal.any([signal, session, AbortSignal.timeout(30000)]);
  try {
    return await execute(url, method, headers, body, abort);
  } catch (e) {
    const code = e.code;
    if (abort.aborted) return { error: "httpAbort" };
    if (code === "EDEST") return { error: "httpTarget" };
    if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return { error: "httpDns" };
    if (code === "ECONNREFUSED") return { error: "httpRefused" };
    if (/CERT|TLS|SSL|ISSUER|SELF_SIGNED/.test(code))
      return { error: "httpTls" };
    return { error: "httpNetwork" };
  }
}
