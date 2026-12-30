import { Minimize } from "./Tray.jsx";
import React, { useEffect, useState, useRef } from "react";
import { FileText, X } from "lucide-react";
import { collectLogs, reportMessage, templatesFor } from "./reports.mjs";
import "./reports.css";

export function TemplateEditor({ items, change, t, busy }) {
  function update(i, patch) {
    change(items.map((item, j) => (j === i ? { ...item, ...patch } : item)));
  }
  return (
    <fieldset
      className="wrTemplates"
      disabled={busy}
      aria-label={t("汇总报告提示词模板", "Report prompt templates")}
    >
      <div className="row">
        <FileText />
        <strong className="grow">
          {t("汇总报告提示词模板", "Report prompt templates")}
        </strong>
        <button
          type="button"
          onClick={() => change([...items, { title: "", prompt: "" }])}
        >
          {t("+ 添加模板", "+ Add template")}
        </button>
      </div>
      <div className="wrTemplateList">
        {items.map((item, i) => (
          <div key={i}>
            <div className="row">
              <label className="grow">
                {t("模板标题", "Title")}
                <input
                  required
                  autoFocus={!item.title && i === items.length - 1}
                  value={item.title}
                  onChange={(e) => update(i, { title: e.target.value })}
                />
              </label>
              <button
                type="button"
                disabled={items.length === 1}
                onClick={() => change(items.filter((_, j) => i !== j))}
              >
                {t("删除", "Remove")}
              </button>
            </div>
            <label>
              {t("提示词", "Prompt")}
              <textarea
                required
                rows={4}
                value={item.prompt}
                onChange={(e) => update(i, { prompt: e.target.value })}
              />
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

export function useReportSelection(request) {
  const suppress = useRef(false),
    drag = useRef(null),
    [range, setRange] = useState(null);
  useEffect(() => {
    const stop = () => {
      drag.current = null;
    };
    window.addEventListener("mouseup", stop);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("mouseup", stop);
      window.removeEventListener("blur", stop);
    };
  }, []);
  const selected = range?.request === request ? range.keys : [];
  function cell(key, edit) {
    return {
      "aria-pressed": selected.includes(key),
      onMouseDown(e) {
        if (e.button === 0) {
          suppress.current = false;
          drag.current = { key, request, moved: false };
        }
      },
      onMouseEnter(e) {
        const start = drag.current;
        if (
          !(e.buttons & 1) ||
          start?.request !== request ||
          (!start.moved && key === start.key)
        )
          return;
        suppress.current = true;
        start.moved = true;
        const [lo, hi] = [key, start.key].sort();
        setRange({
          request,
          keys: request.keys.filter((k) => k >= lo && k <= hi),
        });
      },
      onClick(e) {
        if (e.detail && suppress.current) return;
        if (e.ctrlKey || e.metaKey) {
          setRange({
            request,
            keys: selected.includes(key)
              ? selected.filter((k) => k !== key)
              : [...selected, key],
          });
          return;
        }
        edit();
      },
    };
  }
  return { selected, cell, clear: () => setRange(null) };
}

export function ReportButton({ selected, clear, days, store, t, Modal, send }) {
  const [choose, show] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    warn("");
    show(false);
  }, [selected.join(",")]);
  const templates = templatesFor(store, t),
    rows = collectLogs(selected, days),
    title = t("汇总报告", "Summary report");
  async function submit(template) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    warn("");
    try {
      await send(reportMessage(template, rows, t), controller.signal);
      show(false);
    } catch (e) {
      show(false);
      warn(
        e.message === "noDefault"
          ? t(
              "未找到默认工作区，未发送。",
              "No default workspace. Nothing sent.",
            )
          : t(
              "无法确认发送结果，请检查默认工作区的会话。",
              "Could not confirm delivery. Check the default workspace.",
            ),
      );
    } finally {
      active.current = null;
      wait(false);
    }
  }
  return (
    <>
      <button
        className={rows.length ? "primary" : ""}
        disabled={busy || !rows.length}
        title={t(
          "拖选日期，按 Ctrl / ⌘ 单击增减日期。将日志发送到默认工作区的新会话。",
          "Drag dates or Ctrl/⌘ click to toggle. Send logs to a new session in the default workspace.",
        )}
        onClick={() =>
          templates.length > 1 ? show(true) : submit(templates[0])
        }
      >
        <FileText />
        {busy ? t("发送中…", "Sending…") : title}
      </button>
      {selected.length > 0 && (
        <button
          disabled={busy}
          onClick={clear}
          title={t("清除选择", "Clear selection")}
        >
          {t("已选", "Selected")} {selected.length} ·{" "}
          {rows.length
            ? rows.length + t(" 天有日志", " days with logs")
            : t("无日志", "No logs")}
          <X />
        </button>
      )}
      {error && <small role="alert">{error}</small>}
      {choose && (
        <Modal small title={title} close={() => !busy && show(false)}>
          <div className="wdConfig wrChoose">
            <div className="row">
              <strong className="grow">
                {t("选择报告模板", "Choose a report template")}
              </strong>
              <Minimize />
              <button
                disabled={busy}
                title={t("关闭", "Close")}
                onClick={() => show(false)}
              >
                <X />
              </button>
            </div>
            <small>
              {t(
                "点击模板，将以下日期的日志发送到默认工作区的新会话：",
                "Choose a template to send logs to a new session in the default workspace:",
              )}{" "}
              {rows.map((r) => r.date).join(" · ")}
            </small>
            {templates.map((item, i) => (
              <button key={i} disabled={busy} onClick={() => submit(item)}>
                <strong>{item.title}</strong>
                <small className="muted">{item.prompt}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
