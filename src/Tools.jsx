import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Copy, Check, ChevronRight, Clock, Braces } from "lucide-react";
import "./tools.css";

export function Clip({ value, t }) {
  const [state, set] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      set("ok");
    } catch {
      set("error");
    }
    setTimeout(() => set(""), 1600);
  }
  return (
    <button
      disabled={!value}
      onClick={copy}
      aria-label={t("复制", "Copy")}
      title={t("复制", "Copy")}
    >
      {state === "ok" ? (
        <Check size={15} />
      ) : state ? (
        t("复制失败", "Copy failed")
      ) : (
        <Copy size={15} />
      )}
    </button>
  );
}

import { parse, pretty, toJsonString, fromJsonString } from "./json-codec.mjs";
export { formatJson, pretty } from "./json-codec.mjs";

function Branch({ node, label, comma, expand }) {
  const [open, toggle] = useState(expand);
  const { raw, items, end } = node;
  const group = !!items?.length;
  return (
    <div className="wt-node">
      {group && (
        <button
          aria-expanded={open}
          onClick={() => toggle(!open)}
          aria-label={raw + "…" + end}
        >
          <ChevronRight size={14} />
        </button>
      )}
      <span className="wt-key">{label}</span>
      <span
        className={items ? "" : raw[0] === '"' ? "wt-string" : "wt-literal"}
      >
        {raw}
      </span>
      {group &&
        (open ? (
          <div className="wt-children">
            {items.map((item, i) => (
              <Branch
                key={i}
                {...item}
                expand={expand}
                comma={i < items.length - 1}
              />
            ))}
          </div>
        ) : (
          <button className="wt-count" onClick={() => toggle(true)}>
            … {items.length}
          </button>
        ))}
      {end}
      {comma && ","}
    </div>
  );
}

const sample = `{
  "id": 9876543210123456789,
  "name": "Aurora",
  "active": true,
  "tags": ["sky", "light"],
  "location": { "latitude": 69.65, "city": "Tromsø" }
}`;

function JsonEditor({ text, set, t }) {
  const editor = useRef(null);
  const numbers = useRef(null);
  const count = 1 + (text.match(/\r\n?|\n/g)?.length ?? 0);
  const lines = useMemo(
    () => Array.from({ length: count }, (_, i) => i + 1).join("\n"),
    [count],
  );
  function syncScroll() {
    numbers.current.style.transform = `translateY(${-editor.current.scrollTop}px)`;
  }
  useLayoutEffect(syncScroll, [text]);
  return (
    <div className="wt-editor">
      <div className="wt-gutter" aria-hidden="true">
        <div ref={numbers}>{lines}</div>
      </div>
      <textarea
        ref={editor}
        wrap="off"
        spellCheck={false}
        value={text}
        onScroll={syncScroll}
        onChange={(e) => set(e.target.value)}
        placeholder={t("在此粘贴 JSON…", "Paste JSON here…")}
      />
    </div>
  );
}

export function JsonTool({ t, store }) {
  const [text, setText] = useState(() => store?.get("json", "") ?? "");
  const [conversionError, report] = useState(false);
  function convert(decode) {
    let result;
    try {
      result = decode ? fromJsonString(text) : toJsonString(text);
    } catch {
      report(true);
      return;
    }
    set(result);
    all(true);
  }
  function set(value) {
    report(false);
    setText(value);
    store?.set("json", value);
  }
  const [mode, change] = useState({ expand: true, key: 0 });
  const { root, compact, error } = useMemo(() => parse(text), [text]);
  const all = (expand) => change({ expand, key: mode.key + 1 });
  return (
    <div className="wt wt-json">
      <section>
        <header className="row">
          <strong>JSON</strong>
          <button
            onClick={() => {
              set(sample);
              all(true);
            }}
          >
            {t("示例", "Example")}
          </button>
          <button
            className="primary"
            disabled={!root}
            onClick={() => {
              set(pretty(text));
              all(true);
            }}
          >
            {t("格式化", "Format")}
          </button>
          <button disabled={!root} onClick={() => set(compact)}>
            {t("压缩", "Minify")}
          </button>
          <button
            disabled={!root}
            title={t(
              "压缩并转义为带双引号的字符串",
              "Minify and escape as a quoted JSON string",
            )}
            onClick={() => convert(false)}
          >
            {t("转字符串", "To string")}
          </button>
          <button
            disabled={root?.raw?.[0] !== '"'}
            title={t(
              "去掉一层转义并格式化 JSON",
              "Unescape one layer and format JSON",
            )}
            onClick={() => convert(true)}
          >
            {t("转 JSON", "To JSON")}
          </button>
          <Clip value={text} t={t} />
        </header>
        <JsonEditor text={text} set={set} t={t} />
        <footer
          role="status"
          className={
            error || conversionError ? "wt-error" : root ? "wt-string" : "muted"
          }
        >
          {error ||
            (conversionError &&
              t(
                "字符串内不是可格式化的 JSON，已保留原文。",
                "Cannot format the JSON inside this string. Input unchanged.",
              )) ||
            (root
              ? "✓ " + t("校验通过", "Valid JSON")
              : t("本地校验", "Local validation"))}
        </footer>
      </section>
      <section>
        <header className="row">
          <strong>{t("树视图", "Tree")}</strong>
          <button disabled={!root} onClick={() => all(true)}>
            {t("展开", "Expand")}
          </button>
          <button disabled={!root} onClick={() => all(false)}>
            {t("收起", "Collapse")}
          </button>
        </header>
        {root ? (
          <div className="wt-tree">
            <Branch key={mode.key} node={root} expand={mode.expand} />
          </div>
        ) : (
          <div className="wt-empty">
            <Braces size={32} />
            {error
              ? t("请修正 JSON", "Fix JSON to preview")
              : t("等待输入", "Waiting for input")}
          </div>
        )}
      </section>
    </div>
  );
}

function fields(ms) {
  const d = new Date(ms);
  if (!Number.isFinite(+d)) return null;
  const local = new Date(+d - d.getTimezoneOffset() * 60000);
  if (!Number.isFinite(+local)) return null;
  const stamp = (date) => date.toISOString().slice(0, -1).replace("T", " ");
  return [String(ms / 1000), String(ms), stamp(local), stamp(d)];
}

function convert(i, text) {
  const s = text.trim();
  if (i < 2) {
    if (!(i ? /^-?\d+$/ : /^-?\d+(\.\d{1,3})?$/).test(s)) return null;
    return fields(Math.round(Number(s) * (i ? 1 : 1000)));
  }
  const iso = s.replace(" ", "T");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?$/.test(iso)) return null;
  const values = fields(Date.parse(iso + (i === 3 ? "Z" : "")));
  return values?.[i].replace(" ", "T").startsWith(iso) ? values : null;
}

function timeState(input) {
  const { index, draft } = input ?? {};
  if (![0, 1, 2, 3].includes(index) || typeof draft !== "string") {
    return { values: fields(Date.now()) };
  }
  return { index, draft, values: convert(index, draft) };
}

export function TimeTool({ t, store }) {
  const [{ values, index, draft }, set] = useState(() =>
    timeState(store?.get("time", null)),
  );
  function update(input) {
    set(timeState(input));
    store?.set("time", input);
  }
  const names = [
    t("Unix 秒", "Unix seconds"),
    t("Unix 毫秒", "Unix milliseconds"),
    t("本地时间", "Local time") +
      " · " +
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    "UTC",
  ];
  return (
    <div className="wt wt-time">
      <section>
        <header className="row">
          <Clock size={18} />
          <strong>{t("时间戳转换", "Timestamp converter")}</strong>
          <button className="primary" onClick={() => update(null)}>
            {t("当前时间", "Now")}
          </button>
        </header>
        <div className="wt-fields">
          {names.map((name, i) => {
            const value = index === i ? draft : (values?.[i] ?? "");
            return (
              <div key={i}>
                <label htmlFor={"wt-date-" + i}>{name}</label>
                <div className="row">
                  <input
                    id={"wt-date-" + i}
                    value={value}
                    placeholder={i > 1 ? "YYYY-MM-DD HH:mm:ss.SSS" : "0"}
                    aria-invalid={!values && index === i}
                    onChange={({ target: { value } }) =>
                      update({ index: i, draft: value })
                    }
                  />
                  <Clip value={value} t={t} />
                </div>
              </div>
            );
          })}
        </div>
        <footer role="status" className={values ? "muted" : "wt-error"}>
          {values
            ? t("编辑任一项即可转换", "Edit any field to convert")
            : t("请输入有效的时间或时间戳", "Enter a valid date or timestamp")}
        </footer>
      </section>
    </div>
  );
}
