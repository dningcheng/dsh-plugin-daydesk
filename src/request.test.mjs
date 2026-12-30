import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, restoreRequest, snapshot, toCurl } from "./request.mjs";

const row = (key, value) => ({ key, value });
const sample = {
  id: "a",
  name: "Test",
  group: "demo",
  method: "POST",
  url: "https://example.org:9443/users/:id/{org}/:id?x={other}#/:frag",
  params: [],
  headers: [],
  path: true,
  pathParams: [row("id", "a /?#%"), row("org", "中文")],
};

test("URL encoded forms preserve duplicates, escape special characters and skip empty keys", () => {
  const item = {
    ...sample,
    bodyMode: "encoded",
    body: "unused",
    headers: [row("Content-Type", "application/json")],
    encoded: [
      row(" q ", "a&b +"),
      row("q", "中文"),
      row("flag", ""),
      row(" ", "ignore"),
    ],
  };
  const { headers, body } = buildRequest(item);
  assert.equal(String(body), "q=a%26b+%2B&q=%E4%B8%AD%E6%96%87&flag=");
  assert.match(
    headers.get("content-type"),
    /^application\/x-www-form-urlencoded/,
  );
  assert.ok(toCurl(item).includes(String(body)));
  assert(!("encoded" in snapshot(item)));
});
test("multipart sends text and repeated files with a browser boundary; never persists files", async () => {
  const item = {
    ...sample,
    bodyMode: "multipart",
    headers: [row("Content-Type", "application/json")],
    multipart: [
      row("title", "@literal"),
      {
        key: "docs",
        type: "file",
        files: [new File(["abc"], "a.txt"), new File(["xyz"], "b.txt")],
      },
      { key: "", type: "file" },
    ],
  };
  const { url, headers, body } = buildRequest(item);
  assert(!headers.has("content-type"));
  const req = new Request(url, { method: "POST", headers, body });
  assert.match(
    req.headers.get("content-type"),
    /^multipart\/form-data; boundary=/,
  );
  const parsed = await req.formData();
  assert.equal(parsed.get("title"), "@literal");
  assert.deepEqual(
    parsed.getAll("docs").map((f) => f.name),
    ["a.txt", "b.txt"],
  );
  assert.equal(await parsed.get("docs").text(), "abc");
  assert(!("multipart" in snapshot(item)));
  assert.throws(() => toCurl(item), /File paths/);
  assert.match(
    toCurl({ ...item, multipart: item.multipart.slice(0, 1) }),
    /--form-string 'title=@literal'/,
  );
  assert.throws(
    () => buildRequest({ ...item, multipart: [{ key: "docs", type: "file" }] }),
    /Choose files/,
  );
  for (const method of ["GET", "HEAD"])
    assert.equal(buildRequest({ ...item, method }).body, undefined);
});

test("new requests leave the URL literal, without extracting path keys", () => {
  const { url } = buildRequest(sample);
  assert.equal(url.pathname, "/users/:id/%7Borg%7D/:id");
  assert.equal(url.searchParams.get("x"), "{other}");
  assert.equal(url.hash, "#/:frag");
});
test("restore saved public path substitutions once only", () => {
  const saved = restoreRequest(sample);
  assert.equal(
    saved.url,
    "https://example.org:9443/users/a%20%2F%3F%23%25/%E4%B8%AD%E6%96%87/a%20%2F%3F%23%25",
  );
  assert.ok(!("pathParams" in saved));
  assert.deepEqual(restoreRequest(saved), saved);
  assert.equal(
    restoreRequest({ ...sample, pathParams: [row("id", "..")] }).url,
    "https://example.org:9443/users/:id/%7Borg%7D/:id",
  );
});

test("append duplicate query and header rows, skip blanks, preserve delimiters", () => {
  const { url, headers } = buildRequest({
    ...sample,
    params: [row("", ""), row("x", "a=& b"), row("x", "")],
    headers: [row("X-A", "test:123"), row("x-a", "456")],
  });
  assert.deepEqual(url.searchParams.getAll("x"), ["{other}", "a=& b", ""]);
  assert.equal(headers.get("X-A"), "test:123, 456");
});

test("ignore nameless query values in requests, cURL and storage but keep named empty values", () => {
  const item = {
    ...sample,
    params: [
      row("", "skip1"),
      row("  ", "skip2"),
      row("page", ""),
      row("", ""),
    ],
  };
  const { url } = buildRequest(item);
  assert.deepEqual(
    [...url.searchParams],
    [
      ["x", "{other}"],
      ["page", ""],
    ],
  );
  assert.doesNotMatch(toCurl(item), /skip1|skip2/);
  assert.deepEqual(snapshot(item).params, [row("page", "")]);
});

test("skip headers without names in requests, cURL and storage", () => {
  const item = {
    ...sample,
    headers: [
      row("", "skip1"),
      row("  ", "skip2"),
      row("X-Empty", ""),
      row("", ""),
    ],
  };
  assert.deepEqual([...buildRequest(item).headers], [["x-empty", ""]]);
  assert.doesNotMatch(toCurl(item), /skip1|skip2/);
  assert.deepEqual(snapshot(item).headers, [row("X-Empty", "")]);
});

test("fail closed for invalid destinations, keys and segments", () => {
  for (const url of [
    "https://me.test:443/api",
    "file:///tmp",
    "bad",
    "https://u:p@x.test",
  ])
    assert.throws(
      () => buildRequest({ ...sample, url, pathParams: [] }, "https://me.test"),
      /external/,
    );
  assert.throws(() => buildRequest({ ...sample, method: "UNKNOWN" }));
  assert.throws(() =>
    buildRequest({ ...sample, headers: [row("bad name", "x")] }),
  );
});

test("save only public fields and literal paths; never save body, response, URL query or fragment", () => {
  const secrets = [
    "Authorization",
    "Proxy-Authorization",
    "x-api-key",
    "Cookie",
    "Set-Cookie",
    "X-Access-Token",
    "p%61ssword",
    "X_Client_Secret",
    "pwd",
    "sessionId",
    "X-CSRF-Token",
    "密码",
  ].map((k) => row(k, "SECRET"));
  secrets.push(row("alias", "Bearer SECRET"), {
    ...row("custom", "SECRET"),
    private: true,
  });
  const saved = restoreRequest({
    ...sample,
    url: "https://api.test/{id}/:token?key=SECRET#SECRET",
    body: "SECRET",
    response: "SECRET",
    params: [...secrets, row("page", "2")],
    headers: [...secrets, row("Accept", "text/html")],
    pathParams: [row("id", "42"), row("token", "SECRET")],
  });
  assert.ok(!JSON.stringify(saved).includes("SECRET"));
  assert.equal(saved.url, "https://api.test/42/:token");
  assert.deepEqual(saved.params, [row("page", "2")]);
  assert.deepEqual(saved.headers, [row("Accept", "text/html")]);
  assert.equal(saved.pathParams, undefined);
  assert.deepEqual(snapshot(saved), saved);
});

test("path opt-out, private path values and literal credential paths", () => {
  const saved = snapshot({ ...sample, path: false });
  assert.equal(saved.url, "https://example.org:9443");
  assert.equal(saved.pathParams, undefined);
  assert.ok(
    !restoreRequest({
      ...sample,
      pathParams: [{ ...row("id", "PRIVATE"), private: true }],
    }).url.includes("PRIVATE"),
  );
  for (const url of [
    "https://u:SECRET@example.org",
    "https://example.org/token/SECRET",
    "https://example.org/pass%77ord=SECRET",
  ])
    assert.ok(!JSON.stringify(snapshot({ ...sample, url })).includes("SECRET"));
});
test("copy POSIX cURL with literal body, apostrophes, headers and query; no network calls", () => {
  const cmd = toCurl({
    ...sample,
    url: "https://example.org/o'neil?first=1#not-sent",
    params: [row("q", "two words")],
    headers: [
      row("X-Note", "O'Brien"),
      row("Content-Type", "application/json"),
    ],
    body: "@literal's\n$foo `text`",
  });
  assert.ok(cmd.startsWith("curl --disable --globoff"));
  assert.ok(cmd.includes("--request 'POST'"));
  assert.ok(
    cmd.includes("--url 'https://example.org/o'\\''neil?first=1&q=two+words'"),
  );
  assert.ok(cmd.includes("--header 'x-note: O'\\''Brien'"));
  assert.ok(cmd.includes("--header 'content-type: application/json'"));
  assert.ok(cmd.endsWith("--data-raw '@literal'\\''s\n$foo `text`'"));
  assert.ok(!cmd.includes("not-sent"));
});
test("copy matches body eligibility, empty headers, content type and validation", () => {
  const item = { ...sample, headers: [row("X-Empty", "")], body: "body" };
  const cmd = toCurl(item);
  assert.match(cmd, /text\/plain;charset=UTF-8/);
  assert.match(cmd, /--header 'x-empty;'/);
  for (const method of ["GET", "HEAD"]) {
    const c = toCurl({ ...item, method });
    assert.doesNotMatch(c, /--data-raw/);
    if (method === "HEAD") assert.match(c, /--head /);
  }
  assert.throws(() => toCurl({ ...item, body: "a\0b" }));
  assert.throws(() => toCurl(item, "https://example.org:9443"));
});
