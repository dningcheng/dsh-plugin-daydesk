import React, { useState, useRef, useEffect } from "react";
import { Calculator, History, Zap, Delete } from "lucide-react";
import { Clip } from "./Tools.jsx";
import { calculate, quick } from "./calculator.mjs";
import "./calculator.css";

function Quick({ t }) {
  const [mode, choose] = useState("discount"),
    [data, set] = useState({});
  const modes = {
    discount: [
      t("折扣", "Discount"),
      t("原价", "Price"),
      t("折数（8.5 折填 8.5）", "Rate (8.5 = pay 85%)"),
      t("实付", "Pay"),
      t("节省", "Save"),
    ],
    change: [
      t("涨跌幅", "Change"),
      t("原值", "Before"),
      t("现值", "After"),
      t("涨跌幅", "Change"),
      t("差额", "Difference"),
    ],
    split: [
      t("AA 分账", "Split bill"),
      t("总金额", "Total"),
      t("人数", "People"),
      t("每人基础金额", "Base per person"),
    ],
  };
  const labels = modes[mode],
    values = data[mode] || ["", ""];
  let result, error;
  if (values.every(Boolean))
    try {
      result = quick(mode, ...values);
    } catch (e) {
      error =
        {
          zero: t("原值不能为零", "Starting value cannot be zero"),
          amount: t(
            "金额非负，最多两位小数",
            "Enter a nonnegative amount with up to two decimal places",
          ),
          people: t("人数为 1–9999 的整数", "Enter 1–9999 people"),
          discount: t("折数范围 0–10", "Enter a rate from 0 to 10"),
        }[e.message] || t("请输入有效数字", "Enter valid numbers");
    }
  return (
    <section>
      <header className="row">
        <Zap />
        <strong>{t("日常速算", "Quick calculations")}</strong>
      </header>
      <div className="wc-quick">
        <div className="row">
          {Object.entries(modes).map(([id, [name]]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onClick={() => choose(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="row">
          {values.map((v, i) => (
            <label key={i} className="grow">
              {labels[i + 1]}
              <input
                inputMode="decimal"
                maxLength={18}
                placeholder={
                  {
                    discount: ["200", "8.5"],
                    change: ["100", "120"],
                    split: ["100", "3"],
                  }[mode][i]
                }
                value={v}
                onChange={(e) =>
                  set({
                    ...data,
                    [mode]: values.map((old, j) =>
                      i === j ? e.target.value : old,
                    ),
                  })
                }
              />
            </label>
          ))}
        </div>
        {error ? (
          <span role="alert">{error}</span>
        ) : (
          <div className="row wc-answer">
            <div className="grow">
              <span>{labels[3]} </span>
              <b>{result?.[0] ?? "—"}</b>
              {result && (
                <div className="muted">
                  {mode === "split"
                    ? result[1]
                      ? t(
                          result[1] + " 人各多付 0.01",
                          result[1] + " people add 0.01 each",
                        )
                      : t("正好平分", "Split evenly")
                    : labels[4] + " " + result[1]}
                </div>
              )}
            </div>
            <Clip value={result?.[0]} t={t} />
          </div>
        )}
      </div>
    </section>
  );
}
const keys = [
  "AC",
  "(",
  ")",
  "⌫",
  "√",
  "x²",
  "%",
  "÷",
  "7",
  "8",
  "9",
  "×",
  "4",
  "5",
  "6",
  "−",
  "1",
  "2",
  "3",
  "+",
  "0",
  ".",
  "π",
  "=",
];
export default function CalculatorTool({ t, visible }) {
  const [expr, set] = useState(""),
    [history, save] = useState([]),
    [done, finish] = useState(false),
    [invalid, warn] = useState(false);
  const field = useRef(null);
  useEffect(() => {
    if (visible) field.current.focus();
  }, [visible]);
  let value = "",
    error = "";
  if (expr.trim())
    try {
      value = calculate(expr);
    } catch (e) {
      error =
        {
          zero: t("不能除以零", "Cannot divide by zero"),
          root: t("负数不能开平方", "Negative square root"),
          range: t("数值超出范围", "Out of range"),
        }[e.message] ||
        (invalid
          ? t("请检查算式和括号", "Check expression and parentheses")
          : "");
    }
  function update(text, completed = false) {
    set(text);
    finish(completed);
    warn(false);
  }
  function press(key) {
    const el = field.current;
    let a = el.selectionStart,
      b = el.selectionEnd;
    el.focus();
    if (key === "AC") return update("");
    if (key === "=") {
      if (!value) return warn(true);
      if (!done)
        save(
          [[expr, value], ...history.filter(([s]) => s !== expr)].slice(0, 30),
        );
      update(value, true);
      return;
    }
    if (key === "⌫") {
      if (a === b) a = Math.max(0, a - 1);
      key = "";
    }
    if (key === "√" || key === "x²") {
      const whole = a === b && value;
      if (whole) {
        a = 0;
        b = expr.length;
      }
      const body = expr.slice(a, b);
      key =
        key === "√"
          ? body
            ? "√(" + body + ")"
            : "√"
          : body
            ? "(" + body + ")²"
            : "²";
    } else if (done && /^[0-9.(π]$/.test(key)) {
      a = 0;
      b = expr.length;
    }
    const next = expr.slice(0, a) + key + expr.slice(b);
    if (next.length > 512) return;
    update(next);
    queueMicrotask(() => el.setSelectionRange(a + key.length, a + key.length));
  }
  return (
    <div className="wt wc">
      <section className="wc-main">
        <header className="row">
          <Calculator />
          <strong>{t("计算器", "Calculator")}</strong>
          <Clip value={value} t={t} />
        </header>
        <div className="wc-display">
          <input
            ref={field}
            maxLength={512}
            aria-label={t("算式", "Expression")}
            spellCheck={false}
            placeholder="(120 + 80) × 0.85"
            value={expr}
            onChange={(e) => update(e.target.value)}
            onKeyDown={(e) => {
              if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
              if (["Enter", "=", "Escape"].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
                press(e.key === "Escape" ? "AC" : "=");
              } else if (done && /^[0-9.(]$/.test(e.key)) {
                e.preventDefault();
                update(e.key);
              }
            }}
          />
          <output aria-live="polite">
            {error ? (
              <small role="alert">{error}</small>
            ) : (
              value || (expr ? "…" : "0")
            )}
          </output>
        </div>
        <div className="wc-pad">
          {keys.map((key) => (
            <button
              key={key}
              className={
                key === "="
                  ? "primary"
                  : key === "AC"
                    ? "wc-clear"
                    : /^[0-9.]$/.test(key)
                      ? ""
                      : "wc-op"
              }
              aria-label={key === "⌫" ? t("退格", "Backspace") : key}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => press(key)}
            >
              {key === "⌫" ? <Delete /> : key}
            </button>
          ))}
        </div>
        <footer className="muted">
          {t(
            "回车确认 · Esc 清空 · 加减百分比按当前值计算，如 200 − 15% = 170",
            "Enter to confirm · Esc to clear · 200 − 15% = 170",
          )}
        </footer>
      </section>
      <div className="wc-side">
        <Quick t={t} />
        <section>
          <header className="row">
            <History />
            <strong>{t("计算历史", "History")}</strong>
            <button disabled={!history.length} onClick={() => save([])}>
              {t("清空", "Clear")}
            </button>
          </header>
          <div className="wc-history">
            {!history.length ? (
              <p className="muted">
                {t(
                  "按等号保存，点击记录可重新编辑算式。",
                  "Press = to save. Click an entry to edit it.",
                )}
              </p>
            ) : (
              history.map(([s, v]) => (
                <div key={s} className="row">
                  <button
                    className="grow"
                    onClick={() => {
                      update(s);
                      field.current.focus();
                    }}
                  >
                    <span className="muted">{s}</span>
                    <b>= {v}</b>
                  </button>
                  <Clip value={v} t={t} />
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
