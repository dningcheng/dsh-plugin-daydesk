// Shared by the browser and host. The JSON envelope and binary payload are
// separate so multipart bytes, filenames and duplicate fields stay intact.
export const media = "application/vnd.daydesk.http";
export const limit = 64 * 1024 * 1024;
export async function packRequest(token, { url, headers, body }, method) {
  if (body instanceof FormData) {
    let bytes = 0;
    for (const value of body.values()) {
      bytes += typeof value === "string" ? value.length : value.size;
      if (bytes > limit) throw Error("httpLarge");
    }
  }
  const encoded = new Response(body, { headers });
  const payload = await encoded.blob();
  const meta = new TextEncoder().encode(
    JSON.stringify({
      token,
      url: url.href,
      method,
      headers: [...encoded.headers],
    }),
  );
  if (meta.length > 65536 || payload.size > limit) throw Error("httpLarge");
  const prefix = new Uint8Array(4);
  new DataView(prefix.buffer).setUint32(0, meta.length);
  return new Blob([prefix, meta, payload], { type: media });
}
export async function readResult(r) {
  const max = 2 * 1024 * 1024,
    reader = r.body?.getReader(),
    decoder = new TextDecoder();
  let raw = "",
    size = 0,
    cut = false;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    const bytes = value.subarray(0, max - size);
    size += bytes.length;
    raw += decoder.decode(bytes, { stream: true });
    if (bytes.length < value.length) {
      cut = true;
      await reader.cancel().catch(() => {});
      break;
    }
  }
  return {
    ok: r.ok,
    status: (r.status + " " + r.statusText).trim(),
    raw: raw + decoder.decode(),
    size,
    cut,
    headers: Array.from(r.headers)
      .filter(([k]) => k !== "set-cookie" && k !== "set-cookie2")
      .map(([k, v]) => k + ": " + v)
      .join("\n"),
  };
}
