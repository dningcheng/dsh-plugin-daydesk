import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Plus,
  ListTree,
  Minimize2,
  Search,
  Send,
  Copy,
  Trash2,
  Folder,
  ChevronRight,
  Radio,
  Square,
} from "lucide-react";
import { readResult } from "../http.js";
import "./api.css";
import { filterNames } from "./search.mjs";

import { formatJson } from "./json-codec.mjs";
import {
  methods,
  snapshot,
  restoreRequest,
  toCurl,
  sensitive,
  buildRequest,
} from "./request.mjs";
const fresh = (group = "") => ({
  id: crypto.randomUUID(),
  name: "",
  group,
  method: "GET",
  url: "",
  params: [],
  headers: [],
  body: "",
  bodyMode: "raw",
  encoded: [],
  multipart: [],
  path: false,
});
function load(store) {
  const list = store.get("api", null);
  if (!list?.length) return [fresh()];
  return list.map((item) => ({ ...fresh(), ...restoreRequest(item) }));
}

function FileField({ row, i, disabled, t, patch }) {
  const input = useRef(null),
    files = row.files || [];
  return (
    <div className="waFileField">
      <input
        hidden
        type="file"
        multiple
        ref={input}
        aria-label={t("上传文件", "Upload files") + " " + (i + 1)}
        disabled={disabled}
        onChange={(e) => {
          const selected = Array.from(e.target.files);
          if (selected.length) patch({ files: [...files, ...selected] });
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current.click()}
      >
        {files.length
          ? t("继续添加", "Add more")
          : t("选择文件", "Choose files")}
      </button>
      {files.map((file, j) => (
        <button
          key={j}
          type="button"
          disabled={disabled}
          title={file.name}
          aria-label={t("移除文件 ", "Remove file ") + file.name}
          onClick={() => patch({ files: files.filter((_, k) => k !== j) })}
        >
          <span>{file.name}</span> ×
        </button>
      ))}
    </div>
  );
}
function Rows({ rows, update, kind, disabled, t }) {
  const multipart = kind === "multipart",
    form = multipart || kind === "encoded";
  const keyLabel =
    kind === "headers"
      ? t("请求头名称", "Header name")
      : t("参数名", "Query key");
  const valueLabel = t("值", "Value");
  const last = rows.at(-1);
  // Render the spare row in place so typing the first character keeps focus.
  const visibleRows =
    !last || last.key || last.value || last.type === "file"
      ? [...rows, { key: "", value: "" }]
      : rows;
  return (
    <div className="waRows">
      {visibleRows.map((row, i) => {
        const spare = i === visibleRows.length - 1;
        const hidden = sensitive(row);
        // Renaming a sensitive key must not publish its existing value mid-edit.
        const patch = (p) => {
          const next = [...rows];
          next[i] = {
            ...row,
            private: row.private || (hidden && !!row.value),
            ...p,
          };
          update(next);
        };
        return (
          <div
            className={
              "waPair" +
              (form ? " waFormPair" : "") +
              (multipart ? " waMultipart" : "")
            }
            key={i}
          >
            <input
              disabled={disabled}
              autoComplete="off"
              placeholder={keyLabel}
              aria-label={`${keyLabel} ${i + 1}`}
              value={row.key}
              onChange={(e) => patch({ key: e.target.value })}
            />
            {multipart && (
              <select
                aria-label={t("字段类型", "Field type") + " " + (i + 1)}
                disabled={disabled}
                value={row.type || "text"}
                onChange={(e) =>
                  patch({ type: e.target.value, files: [], value: "" })
                }
              >
                <option value="text">{t("文本", "Text")}</option>
                <option value="file">{t("文件", "File")}</option>
              </select>
            )}
            {multipart && row.type === "file" ? (
              <FileField {...{ row, i, disabled, t, patch }} />
            ) : (
              <input
                disabled={disabled}
                autoComplete="off"
                placeholder={valueLabel}
                aria-label={`${valueLabel} ${i + 1}`}
                value={row.value}
                onChange={(e) => patch({ value: e.target.value })}
              />
            )}
            {!form && (
              <label
                title={t("仅本次使用，不保存此行", "Do not save this row")}
              >
                <input
                  type="checkbox"
                  checked={hidden || !!row.private}
                  disabled={disabled || hidden}
                  onChange={(e) => patch({ private: e.target.checked })}
                />
                {t("私密", "Private")}
              </label>
            )}
            {!spare && (
              <button
                disabled={disabled}
                aria-label={`${t("删除行", "Delete row")} ${i + 1}`}
                onClick={() => update(rows.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
function DeleteRequest({ disabled, t, remove }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null),
    trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (e) => {
      if (!anchor.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      ref={anchor}
      className="waDelete"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        title={t("删除接口", "Delete request")}
        onClick={() => setOpen(!open)}
      >
        <Trash2 />
      </button>
      {open && !disabled && (
        <div
          role="dialog"
          aria-label={t("删除接口", "Delete request")}
          className="waConfirm"
        >
          <strong>{t("删除此接口？", "Delete request?")}</strong>
          <div className="row">
            <button onClick={close}>{t("取消", "Cancel")}</button>
            <button
              onClick={() => {
                close();
                remove();
              }}
            >
              {t("确认删除", "Delete")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const hasBody = (method) => !["GET", "HEAD"].includes(method);
const defaultTab = (method) => (hasBody(method) ? "body" : "params");
export default function Api({ t, locked, store }) {
  const [items, set] = useState(() => load(store)),
    [id, select] = useState(items[0].id),
    [query, search] = useState(""),
    [tab, open] = useState(defaultTab(items[0].method)),
    [view, show] = useState("JSON"),
    [folded, fold] = useState(new Set()),
    [searchFolded, foldSearch] = useState(new Set()),
    [feedback, notify] = useState(""),
    [bodyError, invalid] = useState(""),
    [fail, warn] = useState(false),
    [direct, setDirect] = useState(false),
    [busy, run] = useState(false),
    [result, output] = useState(null),
    [copied, mark] = useState("");
  const controller = useRef(null),
    drag = useRef(null),
    a = items.find((x) => x.id === id) || items[0],
    disabled = locked || busy;
  const untitled = t("未命名接口", "Untitled"),
    uncat = t("未分组", "Ungrouped"),
    canBody = hasBody(a.method);
  const searching = !!query.trim();
  const collapsed = searching ? searchFolded : folded;
  function toggle(group, collapse, setter = fold) {
    setter((prev) => {
      const next = new Set(prev);
      if (collapse) next.add(group);
      else next.delete(group);
      return next;
    });
  }
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => notify(""), 3200);
    return () => clearTimeout(timer);
  }, [feedback]);
  const filtered = filterNames(items, query, untitled);
  useEffect(() => () => controller.current?.abort(), [locked]);
  function save(xs) {
    if (disabled) return;
    set(xs);
    try {
      store.set("api", xs.map(snapshot));
      warn(false);
    } catch {
      warn(true);
    }
  }
  function change(p) {
    if ("method" in p) open(defaultTab(p.method));
    invalid("");
    notify("");
    mark("");
    save(items.map((x) => (x === a ? { ...x, ...p } : x)));
    output(null);
  }
  function pick(x) {
    select(x.id);
    open(defaultTab(x.method));
    invalid("");
    notify("");
    output(null);
    mark("");
  }
  function add(group) {
    const x = fresh(group);
    toggle(group, false);
    save([...items, x]);
    pick(x);
    search("");
  }
  function drop(e, group, target) {
    e.preventDefault();
    const x = items.find((i) => i.id === drag.current);
    if (!x || disabled || x === target) return;
    const xs = items.filter((i) => i !== x);
    xs.splice(target ? xs.indexOf(target) : xs.length, 0, { ...x, group });
    save(xs);
    toggle(group, false);
    toggle(group, false, foldSearch);
  }
  function transform(compact) {
    try {
      change({ body: formatJson(a.body, compact) });
    } catch (e) {
      invalid(t("JSON 格式错误：", "Invalid JSON: ") + e.message);
    }
  }
  async function copyRequest() {
    let cmd;
    try {
      cmd = toCurl(a, location.origin, t);
    } catch (e) {
      notify(e.message);
      return;
    }
    try {
      await navigator.clipboard.writeText(cmd);
      notify({ copied: true });
    } catch {
      notify(
        t(
          "复制失败，请检查剪贴板权限",
          "Copy failed. Check clipboard permissions.",
        ),
      );
    }
  }
  async function send() {
    if (disabled || controller.current) return;
    const c = new AbortController(),
      start = performance.now(),
      timer = setTimeout(() => c.abort(), 30000);
    controller.current = c;
    run(true);
    output(null);
    mark("");
    const elapsed = () => Math.round(performance.now() - start);
    try {
      const prepared = buildRequest(a, location.origin, t);
      const response = direct
        ? await readResult(
            await fetch(prepared.url, {
              method: a.method,
              headers: prepared.headers,
              body: prepared.body,
              credentials: "omit",
              redirect: "error",
              mode: "cors",
              referrerPolicy: "no-referrer",
              cache: "no-store",
              signal: c.signal,
            }),
          )
        : await store.sendHttp(prepared, a.method, c.signal);
      output({ ...response, ms: elapsed() });
    } catch (e) {
      const errors = {
        httpAbort: t("已取消或超时", "Cancelled or timed out"),
        httpLarge: t(
          "宿主请求体上限为 64 MiB，请缩小文件。",
          "Host body limit: 64 MiB.",
        ),
        httpVersion: t(
          "请完全退出并重启 DSH，加载新版插件服务。",
          "Restart DSH to load the updated host plugin.",
        ),
        httpHost: t(
          "无法连接 DSH 宿主，请检查连接或重启 DSH。",
          "Check the DSH connection or restart DSH.",
        ),
        locked: t("请重新解锁工作空间", "Unlock the workspace again"),
        httpTarget: t("不支持该目标地址", "Unsupported destination"),
        httpInvalid: t(
          "请求格式不正确，请检查地址或请求头",
          "Invalid request URL or headers",
        ),
        httpDns: t(
          "无法解析域名，请检查地址及 DNS。",
          "Cannot resolve hostname. Check URL and DNS.",
        ),
        httpRefused: t(
          "连接被拒绝，请检查服务是否启动、端口是否正确。",
          "Connection refused. Check service and port.",
        ),
        httpTls: t(
          "HTTPS 证书或 TLS 校验失败，请检查证书和协议。",
          "TLS verification failed. Check certificate and protocol.",
        ),
        httpNetwork: t(
          "宿主网络请求失败，请检查目标服务和网络。",
          "Host request failed. Check service and network.",
        ),
      };
      output({
        ms: elapsed(),
        error: c.signal.aborted
          ? errors.httpAbort
          : errors[e.message] ||
            (e instanceof TypeError
              ? direct
                ? t(
                    "浏览器直连失败，请检查跨域、网络或重定向。",
                    "Check CORS, network or redirects.",
                  )
                : t(
                    "请检查请求头或 DSH 宿主连接。",
                    "Check headers or DSH connection.",
                  )
              : e.message),
      });
    } finally {
      clearTimeout(timer);
      controller.current = null;
      run(false);
    }
  }
  const text = useMemo(() => {
    if (!result || result.error) return "";
    if (view === "Headers") return result.headers;
    if (view === "JSON") {
      try {
        return formatJson(result.raw);
      } catch {
        return result.raw;
      }
    }
    return result.raw;
  }, [result, view]);
  const field = (k) => ({
    disabled,
    value: a[k],
    onChange: (e) => change({ [k]: e.target.value }),
  });
  return (
    <div className="wa">
      <aside>
        <label className="waSearch">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label={t("全局搜索接口名称", "Search all request names")}
            placeholder={t("搜索接口名称", "Search by name")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              foldSearch(new Set());
            }}
          />
        </label>
        <div className="waList">
          {!filtered.length && (
            <div className="waNoMatch" role="status">
              {t("未找到匹配的接口", "No matching requests")}
              <button onClick={() => search("")}>
                {t("清空搜索", "Clear search")}
              </button>
            </div>
          )}
          {[...new Set(filtered.map((x) => x.group))].map((g) => (
            <div key={g}>
              <div
                className="row waGroup"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, g)}
              >
                <button
                  className="waFold"
                  aria-expanded={!collapsed.has(g)}
                  title={g || uncat}
                  onClick={() => {
                    toggle(g, !collapsed.has(g), searching ? foldSearch : fold);
                  }}
                >
                  <ChevronRight />
                  <Folder />
                  <span>{g || uncat}</span>
                </button>
                <button
                  disabled={disabled}
                  title={t("组内新增", "Add to group")}
                  onClick={() => add(g)}
                >
                  <Plus />
                </button>
              </div>
              {!collapsed.has(g) &&
                filtered
                  .filter((x) => x.group === g)
                  .map((x) => (
                    <button
                      key={x.id}
                      className="waItem"
                      aria-pressed={a === x}
                      disabled={busy}
                      draggable={!disabled}
                      onDragStart={(e) => {
                        drag.current = x.id;
                        e.dataTransfer.setData("text/plain", x.id);
                      }}
                      onDragEnd={() => (drag.current = null)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => drop(e, g, x)}
                      onClick={() => pick(x)}
                    >
                      <b
                        style={{
                          color: `var(--${x.method === "GET" ? "good" : x.method === "DELETE" ? "bad" : "accent"})`,
                        }}
                      >
                        {x.method}
                      </b>
                      <span>{x.name || untitled}</span>
                    </button>
                  ))}
            </div>
          ))}
        </div>
      </aside>
      <section>
        <div className="row waRequestNames">
          <input {...field("name")} placeholder={untitled} />
          <input
            {...field("group")}
            placeholder={t("输入分组名", "Set group")}
          />
          <DeleteRequest
            key={a.id}
            t={t}
            disabled={disabled}
            remove={() => {
              const xs = items.filter((x) => x !== a);
              if (!xs.length) xs.push(fresh());
              save(xs);
              pick(xs[0]);
              toggle(xs[0].group, false);
              search("");
            }}
          />
        </div>
        <div className="row">
          <select {...field("method")}>
            {methods.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            {...field("url")}
            aria-label={t("请求地址", "Request URL")}
            autoComplete="off"
            placeholder="https://api.example.com"
          />
          <button
            className="primary"
            disabled={locked}
            onClick={busy ? () => controller.current?.abort() : send}
          >
            {busy ? <Square /> : <Send />}
            {busy ? t("停止", "Stop") : t("发送", "Send")}
          </button>
        </div>
        <div className="waTabs">
          {(canBody
            ? ["body", "params", "headers"]
            : ["params", "headers"]
          ).map((k) => (
            <button key={k} aria-pressed={tab === k} onClick={() => open(k)}>
              {k === "params"
                ? t("URL 参数", "Query")
                : k === "body"
                  ? "Body"
                  : "Headers"}
              {k !== "body" && a[k].some((r) => r.key.trim()) ? " •" : ""}
            </button>
          ))}
          {tab === "body" && (
            <div className="row waBodyTools">
              <select
                title={
                  a.bodyMode === "encoded"
                    ? "application/x-www-form-urlencoded"
                    : a.bodyMode === "multipart"
                      ? "multipart/form-data"
                      : "JSON / Raw"
                }
                disabled={disabled}
                aria-label={t("请求体类型", "Body type")}
                value={a.bodyMode}
                onChange={(e) => change({ bodyMode: e.target.value })}
              >
                <option value="raw">JSON / Raw</option>
                <option value="encoded">x-www-form-urlencoded</option>
                <option value="multipart">form-data</option>
              </select>
              {a.bodyMode === "raw" && (
                <>
                  <button
                    disabled={disabled || !a.body.trim()}
                    aria-label={t("格式化", "Format")}
                    title={t("格式化", "Format")}
                    onClick={() => transform(false)}
                  >
                    <ListTree />
                  </button>
                  <button
                    disabled={disabled || !a.body.trim()}
                    aria-label={t("压缩", "Minify")}
                    title={t("压缩", "Minify")}
                    onClick={() => transform(true)}
                  >
                    <Minimize2 />
                  </button>
                </>
              )}
            </div>
          )}
          <div className="waCurlActions">
            <small role="status" className="waFeedback">
              {feedback?.copied ? t("已复制", "Copied") : ""}
            </small>
            <button
              className="waCurl"
              disabled={locked}
              onClick={copyRequest}
              title={t(
                "复制完整请求（含私密值），不会发送。分享前请脱敏。",
                "Copy without sending. Redact private values before sharing.",
              )}
            >
              <Copy />
              {t("复制 cURL", "Copy cURL")}
            </button>
          </div>
        </div>
        {feedback && !feedback.copied && <small role="alert">{feedback}</small>}
        {tab === "body" ? (
          <>
            {a.bodyMode === "raw" ? (
              <textarea
                {...field("body")}
                spellCheck={false}
                aria-label="Body"
                aria-invalid={!!bodyError}
                placeholder="{}"
              />
            ) : (
              <>
                <small className="muted">
                  {t(
                    "自动设置 Content-Type，表单内容不保存。",
                    "Content-Type is automatic. Form data is not saved.",
                  )}
                </small>
                <Rows
                  key={id + ":" + a.bodyMode}
                  rows={a[a.bodyMode]}
                  kind={a.bodyMode}
                  t={t}
                  disabled={disabled}
                  update={(rows) => change({ [a.bodyMode]: rows })}
                />
              </>
            )}
            {bodyError && <small role="alert">{bodyError}</small>}
          </>
        ) : (
          <Rows
            key={`${id}:${tab}`}
            rows={a[tab]}
            kind={tab}
            t={t}
            disabled={disabled}
            update={(rows) => change({ [tab]: rows })}
          />
        )}
        {fail && (
          <small role="alert">
            {t(
              "保存失败，更改仅在内存中",
              "Save failed. Changes are in memory only.",
            )}
          </small>
        )}
      </section>
      <section>
        <div className="row">
          <strong>{t("响应", "Response")}</strong>
          <select
            aria-label={t("发送方式", "Transport")}
            disabled={disabled}
            value={direct ? "direct" : "host"}
            onChange={(e) => {
              setDirect(e.target.value === "direct");
              output(null);
              mark("");
            }}
          >
            <option value="host">{t("宿主发送", "DSH host")}</option>
            <option value="direct">{t("浏览器直连", "Browser")}</option>
          </select>
          <button
            disabled={!text}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                mark("✓");
              } catch {
                mark("!");
              }
            }}
          >
            <Copy />
            {copied || t("复制", "Copy")}
          </button>
        </div>
        <div className="waTabs">
          {["JSON", "Raw", "Headers"].map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                show(v);
                mark("");
              }}
            >
              {v}
            </button>
          ))}
        </div>
        {result ? (
          <>
            <div className="row">
              <b style={{ color: result.ok ? "var(--good)" : "var(--bad)" }}>
                {result.status || t("失败", "Failed")}
              </b>
              {result.ms} ms ·{" "}
              {result.cut
                ? t("超过 2 MiB，已截断", "Truncated at 2 MiB")
                : `${result.size || 0} B`}
            </div>
            <pre>{result.error || text || t("空响应", "Empty")}</pre>
          </>
        ) : (
          <div className="waEmpty">
            <Radio />
            {busy
              ? t("请求中…", "Sending…")
              : t("发送请求后查看响应", "Send a request to see the response")}
          </div>
        )}
        <small>
          {direct
            ? t(
                "浏览器直连 · 受 CORS 限制 · 不跟随重定向",
                "Browser · CORS applies · No redirects",
              )
            : t(
                "从 DSH 所在电脑发送 · 不带 Cookie · 不跟随重定向",
                "From DSH host · No cookies or redirects",
              )}
        </small>
      </section>
    </div>
  );
}
