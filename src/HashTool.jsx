import React, { useState, useMemo } from "react";
import { Hash, Shuffle, RefreshCw } from "lucide-react";
import { Clip } from "./Tools.jsx";
import { digest, alphabet, generate } from "./hash.mjs";
import "./hash.css";

function Digests({ t }) {
  const [text, input] = useState(""),
    [upper, toggle] = useState(false),
    [expected, compare] = useState("");
  const result = useMemo(() => digest(text), [text]);
  const match = result.values.indexOf(expected.trim().toLowerCase());
  const names = ["MD5", "SHA-256", "SHA-512"];
  return (
    <section>
      <header className="row">
        <Hash />
        <strong>{t("文本摘要", "Text digest")}</strong>
        <label>
          <input
            type="checkbox"
            checked={upper}
            onChange={(e) => toggle(e.target.checked)}
          />
          {t("大写", "Uppercase")}
        </label>
        <button
          onClick={() => {
            input("");
            compare("");
          }}
        >
          {t("清空", "Clear")}
        </button>
      </header>
      <div className="wh-body">
        <label className="row">
          <b className="grow">{t("原文", "Input")}</b>
          <span className="muted">UTF-8 · {result.size} B</span>
        </label>
        <textarea
          aria-label={t("原文", "Input")}
          rows={5}
          value={text}
          spellCheck={false}
          onChange={(e) => input(e.target.value)}
          placeholder={t(
            "输入或粘贴文本，保留空格和换行。当前显示空字符串摘要。",
            "Type or paste text. Whitespace is included. Showing empty string hashes.",
          )}
        />
        {result.values.map((raw, i) => {
          const value = upper ? raw.toUpperCase() : raw;
          return (
            <div key={names[i]}>
              <div className="row">
                <b className="grow">{names[i]}</b>
                <span className="muted">
                  {value.length} {t("位", "chars")}
                </span>
                <Clip value={value} t={t} />
              </div>
              <code>{value}</code>
            </div>
          );
        })}
        <label>
          {t("校验摘要", "Verify digest")}
          <input
            type="text"
            value={expected}
            onChange={(e) => compare(e.target.value)}
            placeholder={t(
              "粘贴待比对的摘要，不区分大小写",
              "Paste a digest (case insensitive)",
            )}
          />
        </label>
        {expected.trim() && (
          <span
            role="status"
            style={{ color: match < 0 ? "var(--bad)" : "var(--good)" }}
          >
            {match < 0
              ? t("未匹配任何摘要", "No matching digest")
              : names[match] + t(" 一致", " matches")}
          </span>
        )}
        <small className="muted">
          {t(
            "仅在本地计算。MD5 仅用于兼容性校验，不适合密码存储。",
            "Local only. MD5 is for compatibility, not password storage.",
          )}
        </small>
      </div>
    </section>
  );
}
function Generator({ t }) {
  const [mode, setMode] = useState("random"),
    [length, resize] = useState("32"),
    [count, batch] = useState("1"),
    [selected, select] = useState([true, true, true, false]),
    [custom, edit] = useState(""),
    [exclude, toggle] = useState(false),
    [output, show] = useState(""),
    [failed, fail] = useState(false);
  const uuid = mode === "uuid",
    random = mode === "random",
    hex = mode === "hex";
  const chars = alphabet(mode, selected, custom, !hex && exclude);
  const error =
    !uuid && !chars.length
      ? t("请至少选择或输入一个可用字符", "Choose at least one character")
      : !uuid && (!Number.isInteger(+length) || +length < 1 || +length > 4096)
        ? t(
            "长度须为 1–4096 的整数",
            "Length must be an integer from 1 to 4096",
          )
        : !Number.isInteger(+count) || +count < 1 || +count > 100
          ? t("数量须为 1–100 的整数", "Count must be an integer from 1 to 100")
          : "";
  function run() {
    try {
      show(generate(uuid ? null : chars, +length, +count));
      fail(false);
    } catch {
      fail(true);
    }
  }
  return (
    <section>
      <header className="row">
        <Shuffle />
        <strong>{t("随机字符串", "Random strings")}</strong>
      </header>
      <div className="wh-body">
        <div className="row">
          {[
            ["random", t("随机串", "Random")],
            ["hex", "Hex"],
            ["uuid", "UUID v4"],
            ["custom", t("自定义", "Custom")],
          ].map(([id, name]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                show("");
                fail(false);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="row">
          <label className="grow">
            {t("长度", "Length")}
            <input
              type="number"
              disabled={uuid}
              min="1"
              max="4096"
              value={uuid ? 36 : length}
              onChange={(e) => resize(e.target.value)}
            />
          </label>
          <label className="grow">
            {t("数量", "Count")}
            <input
              type="number"
              min="1"
              max="100"
              value={count}
              onChange={(e) => batch(e.target.value)}
            />
          </label>
        </div>
        {!uuid && (
          <div className="row">
            {[8, 16, 32, 64, 128].map((n) => (
              <button
                key={n}
                aria-pressed={+length === n}
                onClick={() => resize(String(n))}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        {random && (
          <div className="wh-options">
            {[
              t("数字 0–9", "Digits 0–9"),
              t("小写 a–z", "Lowercase a–z"),
              t("大写 A–Z", "Uppercase A–Z"),
              t("符号 !@#…", "Symbols !@#…"),
            ].map((name, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={selected[i]}
                  onChange={() =>
                    select(selected.map((v, j) => (j === i ? !v : v)))
                  }
                />
                {name}
              </label>
            ))}
          </div>
        )}
        {mode === "custom" && (
          <label>
            {t("可用字符（自动去重）", "Alphabet (duplicates removed)")}
            <input
              type="text"
              maxLength={4096}
              value={custom}
              onChange={(e) => edit(e.target.value)}
              placeholder="ABCDEF0123456789"
            />
          </label>
        )}
        {!hex && !uuid && (
          <label>
            <input
              type="checkbox"
              checked={exclude}
              onChange={(e) => toggle(e.target.checked)}
            />
            {t("排除易混字符", "Exclude similar characters")} 0 1 l I O o
          </label>
        )}
        <span className="muted">
          {uuid
            ? t("标准 UUID v4，含连字符", "UUID v4 with hyphens")
            : hex
              ? t("十六进制字符 0–9、a–f", "Hexadecimal digits 0–9, a–f")
              : t(
                  "从可用字符中独立随机抽取，字符种类数：",
                  "Sample independently from alphabet of size ",
                ) + chars.length}
        </span>
        <button className="primary" disabled={!!error} onClick={run}>
          <RefreshCw />
          {output ? t("重新生成", "Regenerate") : t("生成", "Generate")}
        </button>
        {(error || failed) && (
          <span role="alert" style={{ color: "var(--bad)" }}>
            {error ||
              t("当前环境不支持安全随机生成", "Secure randomness unavailable")}
          </span>
        )}
        <div className="row">
          <b className="grow">{t("生成结果", "Output")}</b>
          <button disabled={!output} onClick={() => show("")}>
            {t("清空", "Clear")}
          </button>
          <Clip value={output} t={t} />
        </div>
        <textarea
          aria-label={t("生成结果", "Output")}
          readOnly
          rows={7}
          value={output}
          placeholder={t(
            "每行一条，可一键复制全部结果",
            "One per line. Copy all at once.",
          )}
        />
      </div>
    </section>
  );
}
export default function HashTool({ t }) {
  return (
    <div className="wt wh">
      <Digests t={t} />
      <Generator t={t} />
    </div>
  );
}
