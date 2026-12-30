export const methods = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

function httpUrl(text) {
  try {
    const u = new URL(text);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u;
  } catch {}
}

// Only v1.2 and earlier snapshots carried a separate pathParams collection.
// Fold saved public values into the editable path once, never into a new request.
export function restoreRequest(item) {
  const u = httpUrl(item.url);
  if (!u || !item.path || !Array.isArray(item.pathParams))
    return snapshot(item);
  const values = new Map(
    storedRows(item.pathParams).map(({ key, value }) => [key, value]),
  );
  const resolved = u.pathname.replace(
    /(?<=\/):([\w-]+)|%7B([\w.-]+)%7D/gi,
    (match, colon, brace) => {
      const value = values.get(colon || brace);
      return value?.trim() && ![".", ".."].includes(value)
        ? encodeURIComponent(value)
        : match;
    },
  );
  u.pathname = resolved;
  return snapshot({ ...item, url: u.href });
}

export function sensitive({ key, value }) {
  let name = key;
  try {
    name = decodeURIComponent(name);
  } catch {}
  name = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_.\-[\]]/g, "");
  return (
    /auth(?!or$)|token|cookie|session|secret|pass|pwd|credential|signature|bearer|csrf|xsrf|jwt|key(?!word)|密码|口令|令牌|密钥|签名|凭证|授权|验证码|^(?:sig|sid|pin|otp|code)$/i.test(
      name,
    ) ||
    /(?:^|\s)(?:basic|bearer|digest)\s|eyJ[\w-]+\.[\w-]+\.|-----BEGIN .*PRIVATE KEY|(?:password|token|secret|api[-_]?key)\s*[=:]/i.test(
      value,
    )
  );
}

function storedRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter(
      (r) =>
        typeof r?.key === "string" &&
        r.key.trim() &&
        typeof r.value === "string" &&
        !r.private &&
        !sensitive(r),
    )
    .map(({ key, value }) => ({ key, value }));
}

export function snapshot({
  id,
  name,
  group,
  method,
  url,
  path,
  params,
  headers,
}) {
  const u = httpUrl(url);
  let base = u?.origin || "";
  if (u && path) {
    let decoded = u.pathname;
    try {
      decoded = decodeURIComponent(u.pathname);
    } catch {}
    if (
      !sensitive({ key: "", value: decoded }) &&
      !/(?:^|\/)(?:password|passwd|pwd|token|secret|api[-_]?key|auth)(?:[=:]|\/(?![:{]))[^/]+/i.test(
        decoded,
      )
    )
      base += u.pathname;
  }
  return {
    id,
    name,
    group,
    method,
    url: base,
    path: !!path,
    params: storedRows(params),
    headers: storedRows(headers),
  };
}

export function buildRequest(a, origin, t = (zh, en) => en) {
  const u = httpUrl(a.url);
  if (!u || u.origin === origin)
    throw Error(
      t(
        "仅允许非本站 HTTP(S) 地址，不可含账号密码",
        "Use an external HTTP(S) URL without userinfo",
      ),
    );
  if (!methods.includes(a.method))
    throw Error(t("不支持此请求方法", "Unsupported method"));
  const headers = new Headers();
  for (const field of ["params", "headers"]) {
    for (const { key, value } of a[field]) {
      const k = key.trim();
      if (!k) continue;
      if (field === "params") u.searchParams.append(k, value);
      else headers.append(k, value);
    }
  }
  let body;
  if (!["GET", "HEAD"].includes(a.method)) {
    const multipart = a.bodyMode === "multipart";
    if (multipart || a.bodyMode === "encoded") {
      body = multipart ? new FormData() : new URLSearchParams();
      // Fetch generates the boundary for multipart. Never reuse a JSON content type.
      headers.delete("content-type");
      if (!multipart)
        headers.set(
          "content-type",
          "application/x-www-form-urlencoded;charset=UTF-8",
        );
      for (const row of a[a.bodyMode] || []) {
        const key = row.key.trim();
        if (!key) continue;
        if (multipart && row.type === "file") {
          if (!row.files?.length)
            throw Error(t("请选择文件：", "Choose files for: ") + key);
          for (const file of row.files) body.append(key, file);
        } else body.append(key, row.value);
      }
    } else body = a.body || undefined;
  }
  return { url: u, headers, body };
}

// POSIX shell quoting. --disable must be first, and --data-raw keeps leading @ literal.
function quote(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}
export function toCurl(item, origin, t = (zh, en) => en) {
  const { url, headers, body } = buildRequest(item, origin, t);
  url.hash = "";
  if (typeof body === "string" && body.includes("\0"))
    throw Error(
      t(
        "Body 含空字符，无法复制为 shell 命令",
        "Cannot export a NUL byte to shell",
      ),
    );
  const args = [
    "curl --disable --globoff",
    item.method === "HEAD" ? "--head" : "--request " + quote(item.method),
    "--url " + quote(url.href),
  ];
  if (typeof body === "string" && !headers.has("content-type"))
    headers.set("content-type", "text/plain;charset=UTF-8");
  for (const [k, v] of headers)
    args.push("--header " + quote(v ? `${k}: ${v}` : `${k};`));
  if (body instanceof FormData) {
    for (const [key, value] of body) {
      if (typeof value !== "string")
        throw Error(
          t(
            "浏览器无法获取文件的完整路径，请直接发送上传请求。",
            "File paths are unavailable. Send the upload directly.",
          ),
        );
      if (/[=\r\n\0]/.test(key) || value.includes("\0"))
        throw Error(
          t("此表单无法导出为 cURL", "Cannot export these fields to cURL"),
        );
      args.push("--form-string " + quote(key + "=" + value));
    }
    if (!body.keys().next().value)
      throw Error(t("请先填写表单参数", "Add a form field first"));
  } else if (body) args.push("--data-raw " + quote(String(body)));
  return args.join(" \\\n  ");
}
