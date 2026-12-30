import { lunarLabel } from "./lunar.mjs";
import React, {
  useState as state,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  Copy,
  ClipboardList,
  ClipboardCheck,
  CalendarCheck,
  CalendarDays,
  LayoutGrid,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Plus,
  NotebookPen,
  Pencil,
  ListChecks,
  Braces,
  Calculator,
  Hash,
  Clock3,
  Radio,
  Server,
  Send,
  Trash2,
  Check,
  Search,
} from "lucide-react";
import "./style.css";
import { DeskWindow, Minimize, Resident, createDock } from "./Tray.jsx";
import "./journal.css";
import { ReportButton, useReportSelection } from "./Reports.jsx";
import { createAlarmMonitor } from "./alarm-monitor.mjs";
import { AlarmOverlay } from "./Alarms.jsx";
import { sendReport } from "./reports.mjs";
import {
  dayStatus,
  numberedLogs,
  adjacentDate,
  entriesFor,
  withEntries,
  matchesFor,
  confirmKey,
} from "./journal.mjs";
import ServerTool from "./ServerTool.jsx";
import SocketTool from "./SocketTool.jsx";
import Api from "./Api.jsx";
import CalculatorTool from "./CalculatorTool.jsx";
import HashTool from "./HashTool.jsx";
import { JsonTool, TimeTool } from "./Tools.jsx";
import { monthDays, keyOf, shift } from "./dates.js";
import { Gate, Controls, Failure } from "./Access.jsx";
import { createStore } from "./store.mjs";
import "./dark.css";
const empty = { tasks: [], log: "" };
function Modal({ close, title, children, small = false }) {
  const el = useRef(null);
  const { visible } = React.useContext(DeskWindow);
  useEffect(() => {
    const d = el.current;
    if (!visible || !d.isConnected) return;
    d.showModal();
    return () => d.close();
  }, [visible]);
  return (
    <dialog
      className={"wd " + (small ? "wdSmall" : "")}
      ref={el}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </dialog>
  );
}
function CopyLogs({ rows, t, data, save, locked }) {
  const reported = dayStatus(data).report;
  const [feedback, setFeedback] = state("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);
  const label = t("复制当天全部日志", "Copy all entries for this day");
  async function copy() {
    try {
      await navigator.clipboard.writeText(numberedLogs(rows));
      setFeedback("ok");
    } catch {
      setFeedback("error");
    }
  }
  return (
    <>
      <button
        className="wjCopy"
        title={label}
        aria-label={label}
        disabled={!rows.length}
        onClick={copy}
      >
        {feedback === "ok" ? <Check /> : <Copy />}
      </button>
      <button
        type="button"
        className="wjReport"
        role="switch"
        aria-checked={reported === true}
        aria-label={t("报工", "Work reporting")}
        disabled={locked || reported === null}
        title={
          reported === null
            ? t("添加工作日志后可标记报工", "Add a journal entry first")
            : t(
                "仅标记当天报工状态，不对外提交",
                "Mark this day locally without submitting",
              )
        }
        onClick={() => save({ ...data, reported: !reported })}
      >
        <span aria-hidden="true" />
        {reported ? t("已报工", "Reported") : t("未报工", "Not reported")}
      </button>
      <small className="muted" role="status">
        {feedback === "ok"
          ? t("已复制", "Copied")
          : feedback
            ? t("复制失败", "Copy failed")
            : ""}
      </small>
    </>
  );
}
function DayColumn({
  data,
  save,
  locked,
  t,
  task = false,
  draft,
  setDraft,
  edit,
  setEdit,
}) {
  const rows = task ? data.tasks : entriesFor(data);
  const EntryInput = task ? "input" : "textarea";
  const [deleting, ask] = state(null);
  const input = useRef(null);
  const list = useRef(null);
  const title = task ? t("待办任务", "Tasks") : t("工作日志", "Journal");
  const label = task
    ? t("任务名称", "Task title")
    : t("日志内容", "Journal entry");
  const confirm = t("确定", "Confirm");
  const cancel = t("取消", "Cancel");
  const change = (next) =>
    save(task ? { ...data, tasks: next } : withEntries(data, next));
  const add = () => {
    if (locked || !draft.trim()) return;
    const value = task
      ? {
          id: crypto.randomUUID(),
          title: draft.trim(),
          detail: "",
          done: false,
        }
      : draft;
    change([...rows, value]);
    setDraft("");
    ask(null);
    input.current?.focus();
    requestAnimationFrame(() =>
      list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }),
    );
  };
  function enter(e, action) {
    if (!confirmKey(e)) return;
    e.preventDefault();
    action();
  }
  function commit() {
    if (locked || !edit?.text.trim()) return;
    change(
      rows.map((row, i) =>
        i !== edit.index
          ? row
          : task
            ? { ...row, title: edit.text.trim(), detail: edit.detail }
            : edit.text,
      ),
    );
    setEdit(null);
  }
  return (
    <section aria-label={title}>
      <b className="row">
        {task ? <ListChecks /> : <NotebookPen />}
        {title}
        <span className="wjCount">
          {task
            ? `${rows.filter((x) => x.done).length}/${rows.length}`
            : rows.length}
        </span>
        {!task && <CopyLogs {...{ rows, t, data, save, locked }} />}
      </b>
      {!locked && (
        <div className="row wjNew">
          <EntryInput
            rows={task ? undefined : 1}
            title={
              task
                ? label
                : t(
                    "回车确认，Shift + 回车换行",
                    "Enter to save, Shift + Enter for a new line",
                  )
            }
            ref={input}
            autoFocus={task}
            className="grow"
            aria-label={label}
            placeholder={
              task
                ? t("添加任务，回车确认", "Add task and press Enter")
                : t("记录日志，回车确认", "Add entry and press Enter")
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => enter(e, add)}
          />
          <button className="primary" disabled={!draft.trim()} onClick={add}>
            <Plus />
            {confirm}
          </button>
        </div>
      )}
      {!rows.length && (
        <p className="muted">
          {task
            ? t("当天暂无任务", "No tasks for this day")
            : t("当天暂无日志", "No entries for this day")}
        </p>
      )}
      <ol className="wjRows" ref={list}>
        {rows.map((row, i) => {
          const text = task ? row.title : row;
          const editing = edit?.index === i;
          const begin = () => {
            ask(null);
            setEdit({ index: i, text, detail: task ? row.detail || "" : "" });
          };
          const titleText = text || t("未命名", "Untitled");
          const editor = {
            value: edit?.text || "",
            autoFocus: true,
            "aria-label": label,
            onChange: (e) => setEdit({ ...edit, text: e.target.value }),
            onKeyDown: (e) => enter(e, commit),
          };
          return (
            <li key={task ? row.id : i}>
              <div className="row wjRow">
                {task ? (
                  <input
                    type="checkbox"
                    checked={row.done}
                    disabled={locked}
                    aria-label={t("完成", "Complete") + " " + titleText}
                    onChange={() =>
                      change(
                        rows.map((x, j) =>
                          j === i ? { ...x, done: !x.done } : x,
                        ),
                      )
                    }
                  />
                ) : (
                  <span className="wjIndex">{i + 1}.</span>
                )}
                {editing ? (
                  <div className="grow wjEditor">
                    {task ? (
                      <>
                        <input {...editor} />
                        <textarea
                          aria-label={t("任务详情", "Task details")}
                          value={edit.detail}
                          onChange={(e) =>
                            setEdit({ ...edit, detail: e.target.value })
                          }
                          placeholder={t(
                            "记录详情、进度或链接…",
                            "Add details, progress or links…",
                          )}
                        />
                      </>
                    ) : (
                      <>
                        <textarea {...editor} />
                        <small className="muted">
                          {t(
                            "回车确认，Shift + 回车换行",
                            "Enter to save, Shift + Enter for a new line",
                          )}
                        </small>
                      </>
                    )}
                    <div className="row">
                      <button
                        className="primary"
                        disabled={!edit.text.trim()}
                        onClick={commit}
                      >
                        <Check />
                        {confirm}
                      </button>
                      <button onClick={() => setEdit(null)}>{cancel}</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      className="wjText grow"
                      disabled={locked || !!edit}
                      onClick={begin}
                    >
                      <span className={task && row.done ? "wjDone" : ""}>
                        {titleText}
                      </span>
                      {task && row.detail && (
                        <small className="muted">{row.detail}</small>
                      )}
                    </button>
                    {!locked && (
                      <div className="row wjActions">
                        <button
                          disabled={!!edit}
                          title={t("编辑", "Edit")}
                          aria-label={`${t("编辑", "Edit")} ${title} ${i + 1}`}
                          onClick={begin}
                        >
                          <Pencil />
                        </button>
                        <button
                          disabled={!!edit}
                          title={t("删除", "Delete")}
                          aria-label={`${t("删除", "Delete")} ${title} ${i + 1}`}
                          onClick={() => ask(i)}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              {deleting === i && (
                <div
                  className="row wjConfirm wjDeleteOverlay"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      ask(null);
                    }
                  }}
                >
                  <button
                    className="wjDelete"
                    onClick={() => {
                      change(rows.filter((_, j) => j !== i));
                      ask(null);
                    }}
                  >
                    {t("确认删除", "Confirm delete")}
                  </button>
                  <button autoFocus onClick={() => ask(null)}>
                    {cancel}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
function Day({ error, date, data, save, close, move, locked, t, lang }) {
  const [taskDraft, setTaskDraft] = state(""),
    [logDraft, setLogDraft] = state(""),
    [taskEdit, setTaskEdit] = state(null),
    [logEdit, setLogEdit] = state(null),
    [discard, ask] = state(false);
  const title = date.toLocaleDateString(lang, {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });
  const changed = !!(
    taskDraft.trim() ||
    logDraft.trim() ||
    (taskEdit &&
      (taskEdit.text !== data.tasks[taskEdit.index].title ||
        taskEdit.detail !== (data.tasks[taskEdit.index].detail || ""))) ||
    (logEdit && logEdit.text !== entriesFor(data)[logEdit.index])
  );
  const leave = (step) => (step ? move(step) : close());
  const navigate = (step) => (changed ? ask({ step }) : leave(step));
  const finish = () => navigate(0);
  const common = { data, save, locked, t };
  return (
    <Modal small title={title} close={finish}>
      <div className="row wdBar">
        <div className="row wjDate">
          <button
            title={t("前一天", "Previous day")}
            aria-label={t("前一天", "Previous day")}
            onClick={() => navigate(-1)}
          >
            <ChevronLeft />
          </button>
          <strong aria-live="polite">{title}</strong>
          <button
            title={t("后一天", "Next day")}
            aria-label={t("后一天", "Next day")}
            onClick={() => navigate(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <span className="muted grow">
          {locked
            ? t("只读", "Read only")
            : error
              ? t("尚未保存", "Not saved")
              : changed
                ? t("有待确认的内容", "Unconfirmed changes")
                : t("确认后自动保存", "Autosave on confirmation")}
        </span>
        <Minimize />
        <button title={t("关闭", "Close")} onClick={finish}>
          <X />
        </button>
      </div>
      {error && (
        <div role="alert">
          {t(
            "本地保存失败，请复制内容后再退出",
            "Save failed. Copy entries before closing.",
          )}
          <button onClick={() => save(data)}>{t("重试", "Retry")}</button>
        </div>
      )}
      {discard && changed && (
        <div role="alert" className="row wjConfirm">
          {t("放弃未确认的修改？", "Discard unconfirmed changes?")}
          <button onClick={() => ask(false)}>
            {t("继续编辑", "Keep editing")}
          </button>
          <button className="wjDelete" onClick={() => leave(discard.step)}>
            {discard.step
              ? t("放弃并切换", "Discard and switch")
              : t("放弃并关闭", "Discard and close")}
          </button>
        </div>
      )}
      <div className="wdSplit wjSplit" onInput={() => ask(false)}>
        <DayColumn
          {...common}
          task
          draft={taskDraft}
          setDraft={setTaskDraft}
          edit={taskEdit}
          setEdit={setTaskEdit}
        />
        <DayColumn
          {...common}
          draft={logDraft}
          setDraft={setLogDraft}
          edit={logEdit}
          setEdit={setLogEdit}
        />
      </div>
    </Modal>
  );
}
function ReportIcon({ done }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 2.5H5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7" />
      <path d="M7.5 10.5h7m-3.5 0V17m-4.5 0h9" />
      {done ? (
        <path d="m14 5 2.5 2.5L22 2" />
      ) : (
        <g strokeWidth="1.8">
          <circle cx="18" cy="5.5" r="4" />
          <path d="M18 3.5v2l1.5 1" />
        </g>
      )}
    </svg>
  );
}

function Calendar({ t, lang, locked, visible, store, send }) {
  const [now, tick] = state(() => new Date()),
    [month, go] = state(null),
    [selection, pick] = state(null),
    [filter, search] = state(""),
    [scope, setScope] = state({ tasks: true, logs: true });
  useEffect(() => {
    const id = setInterval(() => {
      const next = new Date();
      tick((previous) => (keyOf(previous) === keyOf(next) ? previous : next));
    }, 30000);
    return () => clearInterval(id);
  }, []);
  // Keep the editor on its original grid across midnight, even for spillover days.
  const current = month || selection?.grid || now,
    year = current.getFullYear(),
    index = current.getMonth(),
    dates = useMemo(
      () => monthDays(new Date(year, index, 1, 12)),
      [year, index],
    ),
    labels = useMemo(
      () => (lang === "zh" ? dates.map(lunarLabel) : []),
      [dates, lang],
    );
  const [result, set] = state(null),
    [error, warn] = state(false),
    [attempt, retry] = state(0);
  // A → B → A must not reuse the first A's response or unlock stale cards.
  const request = useMemo(
      () => ({ store, dates, keys: dates.map(keyOf), attempt }),
      [store, dates, attempt],
    ),
    { days, failed } = result?.request === request ? result : {},
    date = selection?.date;
  const { selected, cell, clear } = useReportSelection(request);
  useEffect(() => {
    let active = true;
    const months = [...new Set(request.dates.map((d) => keyOf(d).slice(0, 7)))];
    async function load() {
      try {
        const days = await request.store.loadMonths(months);
        if (active) set({ request, days });
      } catch {
        if (active) set({ request, failed: true });
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [request]);
  function save(data) {
    if (!days || !date || locked) return;
    const key = keyOf(date);
    set((prev) => ({ request, days: { ...prev.days, [key]: data } }));
    try {
      store.setDay(key, data);
      warn(false);
    } catch {
      warn(true);
    }
  }
  const within = (d) => d.getMonth() === current.getMonth(),
    records = dates.filter(within).map((d) => days?.[keyOf(d)] || empty),
    tasks = records.flatMap((x) => x.tasks),
    done = tasks.filter((x) => x.done).length;
  const err = error && (
    <div role="alert" style={{ color: "var(--bad)" }}>
      {t(
        "保存失败，请先复制记录再退出。",
        "Save failed. Copy your entries before closing.",
      )}
    </div>
  );
  return (
    <div className="wdCal" style={{ display: visible ? "flex" : "none" }}>
      {err}
      <div className="row wdNav">
        <strong>
          {current.toLocaleDateString(lang, { year: "numeric", month: "long" })}
        </strong>
        <button
          title={t("上月", "Previous month")}
          onClick={() => go(shift(current, -1))}
        >
          <ChevronLeft />
        </button>
        <button
          onClick={() => {
            go(null);
            search("");
          }}
        >
          {t("今天", "Today")}
        </button>
        <button
          title={t("下月", "Next month")}
          onClick={() => go(shift(current, 1))}
        >
          <ChevronRight />
        </button>
        {days && (
          <ReportButton {...{ selected, clear, days, store, t, Modal, send }} />
        )}
        <div className="grow" />
        {days ? (
          <>
            <span className="row muted">
              <ListChecks />
              {t("已完成", "Done")} {done}/{tasks.length}
            </span>
            <span className="row muted">
              <NotebookPen />
              {t("日志", "Notes")}{" "}
              {records.reduce(
                (count, day) => count + entriesFor(day).length,
                0,
              )}
            </span>
          </>
        ) : failed ? (
          <div role="alert" className="row" style={{ color: "var(--bad)" }}>
            {t(
              "日历加载失败，无法编辑。",
              "Calendar unavailable. Editing disabled.",
            )}
            <button
              onClick={() => {
                retry((n) => n + 1);
              }}
            >
              {t("重试", "Retry")}
            </button>
          </div>
        ) : (
          <div role="status">{t("正在加载日历…", "Loading calendar…")}</div>
        )}
        <div
          className="row wdSearchGroup"
          role="group"
          aria-label={t("检索范围", "Search scope")}
        >
          <label className="row wdMonthSearch">
            <Search />
            <input
              type="search"
              placeholder={t("筛选本月事项", "Filter month")}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {[
            ["tasks", t("任务", "Tasks")],
            ["logs", t("日志", "Journal")],
          ].map(([key, label]) => (
            <label className="wdScope" key={key}>
              <input
                type="checkbox"
                checked={scope[key]}
                onChange={(e) =>
                  setScope({ ...scope, [key]: e.target.checked })
                }
              />
              {label}
            </label>
          ))}
          {filter.trim() && !scope.tasks && !scope.logs && (
            <small role="status">
              {t("请选择检索范围", "Choose a search scope")}
            </small>
          )}
        </div>
      </div>
      <div
        className="wdGrid"
        style={{
          gridTemplateRows: `26px repeat(${dates.length / 7},minmax(85px,1fr))`,
        }}
      >
        {dates.slice(0, 7).map((d) => (
          <div className="wdWeek" key={+d}>
            {d.toLocaleDateString(lang, { weekday: "short" })}
          </div>
        ))}
        {dates.map((d, i) => {
          let k = keyOf(d),
            today = k === keyOf(now),
            status = dayStatus(days?.[k] || empty),
            taskLabel =
              status.tasks === null
                ? ""
                : status.tasks
                  ? t("任务已完成", "Tasks complete")
                  : t("任务未完成", "Tasks pending"),
            reportLabel =
              status.report === null
                ? ""
                : status.report
                  ? t("已报工", "Reported")
                  : t("未报工", "Not reported"),
            { tasks: matches, logs: notes } = matchesFor(
              days?.[k] || empty,
              filter,
              scope,
            ),
            fade =
              filter.trim() &&
              (!within(d) || (!matches.length && !notes.length));
          return (
            <button
              key={k}
              aria-label={[k, taskLabel, reportLabel]
                .filter(Boolean)
                .join(" · ")}
              aria-current={today ? "date" : undefined}
              disabled={!days}
              {...cell(k, () => pick({ date: d, grid: current }))}
              className={
                "wdCell " +
                (!within(d) ? "outside " : "") +
                (today ? "today " : "") +
                (fade ? "dim" : "")
              }
            >
              <div className="row">
                <b>{d.getDate()}</b>
                <small>
                  {today && (
                    <span className="wjTodayLabel">{t("今天", "Today")}</span>
                  )}
                  {labels[i]}
                </small>
                <Plus />
              </div>
              {taskLabel && (
                <span
                  aria-hidden="true"
                  className="wjFlag wjTaskFlag"
                  data-done={status.tasks}
                  title={taskLabel}
                >
                  {status.tasks ? <ClipboardCheck /> : <ClipboardList />}
                </span>
              )}
              {reportLabel && (
                <span
                  aria-hidden="true"
                  className="wjFlag wjReportFlag"
                  data-done={status.report}
                  title={reportLabel}
                >
                  <ReportIcon done={status.report} />
                </span>
              )}
              {matches.length > 0 && (
                <span className="wdChip">
                  {matches[0].done ? "✓" : "○"} {matches[0].title}
                  {matches.length > 1 ? " +" + (matches.length - 1) : ""}
                </span>
              )}
              {notes.length > 0 && (
                <span className="wdChip journal wjPreview">
                  <span>{notes[0].trim()}</span>
                  {notes.length > 1 && <span>+{notes.length - 1}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {date && !days && (
        <Modal
          small
          title={t("切换日期", "Changing day")}
          close={() => pick(null)}
        >
          <div className="row wdBar">
            <strong className="grow">{date.toLocaleDateString(lang)}</strong>
            <button title={t("关闭", "Close")} onClick={() => pick(null)}>
              <X />
            </button>
          </div>
          <div className="row" style={{ margin: "auto" }} role="status">
            {failed ? t("加载失败", "Load failed") : t("加载中…", "Loading…")}
            {failed && (
              <button onClick={() => retry((n) => n + 1)}>
                {t("重试", "Retry")}
              </button>
            )}
          </div>
        </Modal>
      )}
      {days && date && (
        <>
          <Day
            key={keyOf(date)}
            move={(step) => {
              const next = adjacentDate(date, step);
              if (next.getFullYear() !== year || next.getMonth() !== index)
                go(next);
              pick({ date: next, grid: next });
            }}
            {...{
              date,
              save,
              t,
              lang,
              locked,
              error: error || store.status === "failed",
            }}
            close={() => pick(null)}
            data={days[keyOf(date)] || empty}
          />
        </>
      )}
    </div>
  );
}
function Desk({ t, lang, store, pick, send }) {
  useSyncExternalStore(store.subscribe, store.snapshot);
  const [view, set] = state(0),
    locked = false,
    [visited, remember] = state([]);
  const tools = [
    [
      Send,
      t("API 调试", "API client"),
      t("管理分组、发送请求并查看响应", "Group requests and inspect responses"),
      Api,
    ],
    [
      Braces,
      t("JSON 格式化", "JSON formatter"),
      t("校验、压缩与浏览嵌套数据", "Validate, minify and explore data"),
      JsonTool,
    ],
    [
      Clock3,
      t("时间戳转换", "Timestamp converter"),
      t("在 Unix、本地时间与 UTC 之间转换", "Convert Unix, local time and UTC"),
      TimeTool,
    ],
    [
      Radio,
      t("WebSocket 调试", "WebSocket client"),
      t(
        "测试连接、收发消息与复用历史地址",
        "Test connections, exchange messages and reuse addresses",
      ),
      SocketTool,
    ],
    [
      Server,
      t("WebSocket 服务", "WebSocket server"),
      t(
        "启动本地端点，接收连接与广播消息",
        "Host an endpoint and broadcast messages",
      ),
      ServerTool,
    ],
    [
      Hash,
      t("Hash 工具", "Hash tools"),
      t(
        "计算文本摘要，生成随机串与 UUID",
        "Hash text and generate random strings or UUIDs",
      ),
      HashTool,
    ],
    [
      Calculator,
      t("计算器", "Calculator"),
      t(
        "计算算式、折扣、涨跌幅与多人分账",
        "Evaluate expressions, discounts, changes and split bills",
      ),
      CalculatorTool,
    ],
  ];
  const title = t("工作空间", "Workspace"),
    cal = t("工作日历", "Calendar"),
    box = t("工具集", "Toolkit");
  return (
    <section className="wd wdPanel" aria-label={title}>
      <div className="row wdBar">
        <span className="row grow">
          <CalendarCheck className="wdBrand" />
          {title}
        </span>
        <div className="row wdTabs">
          <button aria-pressed={!view} onClick={() => set(0)}>
            <CalendarDays />
            {cal}
          </button>
          <button aria-pressed={!!view} onClick={() => set(1)}>
            <LayoutGrid />
            {box}
          </button>
        </div>
        <div className="row grow" style={{ justifyContent: "end" }}>
          <Controls {...{ store, t, pick, Modal }} />
          <Minimize showLabel />
        </div>
      </div>
      <Failure {...{ store, t }} />
      <Calendar visible={view === 0} {...{ t, lang, locked, store, send }} />
      {view === 1 && (
        <div className="wdPortal">
          <h2>{box}</h2>
          <div>
            {tools.map(([Icon, name, desc], i) => (
              <button
                key={i}
                onClick={() => {
                  set(i + 2);
                  remember([...new Set([...visited, i])]);
                }}
              >
                <div className="row">
                  <Icon />
                  <ArrowUpRight />
                </div>
                <strong>{name}</strong>
                <span className="muted">{desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {visited.map((i) => {
        const [, name, , Tool] = tools[i];
        return (
          <div
            key={i}
            className="wdTool"
            role="region"
            aria-label={name}
            style={{ display: view === i + 2 ? "flex" : "none" }}
          >
            <Tool {...{ t, locked, store }} visible={view === i + 2} />
          </div>
        );
      })}
    </section>
  );
}
export default {
  inject: ["slots", "locale", "layout"],
  apply(ctx) {
    const locale = ctx.locale,
      store = createStore();
    store.alarmMonitor = createAlarmMonitor(store);
    ctx.effect(() => store.alarmMonitor.start());
    const dock = createDock();
    function Workspace() {
      const snap = useSyncExternalStore(
          (fn) => locale.subscribe(fn),
          () => locale.getSnapshot(),
        ),
        lang = snap.active.startsWith("zh") ? "zh" : "en",
        t = (z, e) => (lang === "zh" ? z : e || z);
      const pick = () => ctx.get("uiWorkspace").pickDirectory();
      return (
        <Resident
          {...{ dock, store, id, t }}
          layout={ctx.layout}
          styles={deskStyle}
        >
          <Gate {...{ store, t }}>
            <Desk
              send={(text, signal) => sendReport(ctx, text, signal)}
              {...{ t, lang, store, pick }}
            />
          </Gate>
        </Resident>
      );
    }
    const id = "daydesk";
    ctx.slots.inject("shell.overlay", () =>
      ctx.slots.register(
        { name: "shell.overlay", id: "daydesk.alarms" },
        () => <AlarmOverlay {...{ store, locale }} styles={deskStyle} />,
      ),
    );
    ctx.slots.inject("shell.overlay", () =>
      ctx.slots.register(
        { name: "shell.overlay", id: "daydesk.resident" },
        Workspace,
      ),
    );
    ctx.slots.inject("main", () =>
      ctx.slots.register({ name: "main", key: id }, dock.Slot),
    );
    ctx.slots.inject("sidebar.panellist", () =>
      ctx.slots.register(
        {
          name: "sidebar.panellist",
          id,
          order: 1,
          label: () =>
            locale.getLocale().active.startsWith("zh")
              ? "工作空间"
              : "Workspace",
        },
        ({ size }) => <CalendarCheck size={size} />,
      ),
    );
  },
};
