import { Minimize } from "./Tray.jsx";
import React, {
  useState,
  useRef,
  useSyncExternalStore,
  useLayoutEffect,
} from "react";
import { createPortal } from "react-dom";
import { AlarmClock, BellRing, X, Plus, Trash2 } from "lucide-react";
import { localMinute } from "../alarms.js";

import { AlarmDate, AlarmTime } from "./AlarmPickers.jsx";
import "./alarms.css";
const week = [1, 2, 3, 4, 5, 6, 0];
function fresh() {
  return {
    title: "",
    detail: "",
    days: week,
    enabled: true,
    repeat: true,
    ...localMinute(new Date(Date.now() + 300000)),
  };
}
function past(a) {
  return (
    !a.repeat &&
    !(
      new Date(
        a.date +
          "T" +
          a.time
            .split(":")
            .map((v) => v.padStart(2, "0"))
            .join(":"),
      ).getTime() > Date.now()
    )
  );
}
export function AlarmButton({ store, t, Modal }) {
  const [open, show] = useState(false),
    [draft, set] = useState(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const monitor = store.alarmMonitor;
  const { status } = useSyncExternalStore(monitor.subscribe, monitor.snapshot);
  const list = store.get("alarms", []),
    title = t("定时提醒", "Reminders"),
    labels = t(
      ["日", "一", "二", "三", "四", "五", "六"],
      ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    );
  function scheduleLabel(a) {
    if (!a.repeat) return a.date;
    const days = week.filter((d) => a.days.includes(d));
    if (days.length === 7) return t("每天", "Every day");
    if (days.join() === "1,2,3,4,5") return t("周一至周五", "Mon–Fri");
    return days.map((d) => t("周", "") + labels[d]).join(t("、", ", "));
  }
  const original = useRef(null);
  const selectedRow = useRef(null);
  const previousId = useRef(null);
  const titleInput = useRef(null);
  const [creating, setCreating] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(original.current);
  const hasDraft = !!draft && !draft.id && (creating || dirty);
  const cards = hasDraft ? [draft, ...list] : list;
  useLayoutEffect(() => {
    selectedRow.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  }, [draft?.id, hasDraft]);
  useLayoutEffect(() => {
    if (!draft?.id || list.some((a) => a.id === draft.id)) return;
    if (dirty) {
      const { id, ...unsaved } = draft;
      set(unsaved);
      original.current = null;
    } else edit(list[0] || fresh());
  }, [draft, list, dirty]);
  function canLeave() {
    return (
      !dirty ||
      window.confirm(
        t("放弃当前提醒未保存的修改？", "Discard unsaved changes?"),
      )
    );
  }
  function select(item) {
    if (item.id && item.id === draft?.id) return;
    if (canLeave()) edit(item);
  }
  function startNew() {
    if (hasDraft) {
      selectedRow.current?.scrollIntoView?.({
        block: "nearest",
        inline: "nearest",
      });
      titleInput.current?.focus();
      return;
    }
    if (!canLeave()) return;
    previousId.current = draft?.id;
    edit(fresh());
    setCreating(true);
    titleInput.current?.focus();
  }
  function edit(item) {
    setCreating(false);
    original.current = item;
    set(item);
    warn("");
  }
  function close() {
    if (!busy && canLeave()) {
      show(false);
      edit(null);
    }
  }
  function patch(fields) {
    set({ ...draft, ...fields });
    warn("");
  }
  async function save(items, next) {
    wait(true);
    warn("");
    try {
      store.set("alarms", items);
      if (next) edit(next);
      await store.flush();
    } catch {
      warn(
        t(
          "保存失败，请检查工作空间保存状态。",
          "Save failed. Check workspace storage.",
        ),
      );
    } finally {
      wait(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    if (!draft.title.trim())
      return warn(t("请填写提醒标题。", "Enter a reminder title."));
    if (draft.repeat && !draft.days.length)
      return warn(t("请至少选择一天。", "Select at least one day."));
    if (past(draft))
      return warn(t("一次性提醒时间必须晚于现在。", "Choose a future time."));
    const item = {
      ...draft,
      time: draft.time
        .split(":")
        .map((v) => v.padStart(2, "0"))
        .join(":"),
      title: draft.title.trim(),
      detail: (draft.detail ?? "").trim(),
      id: draft.id || crypto.randomUUID(),
      created: Date.now(),
      enabled: true,
    };
    save(
      draft.id
        ? list.map((a) => (a.id === draft.id ? item : a))
        : [item, ...list],
      item,
    );
  }
  return (
    <>
      <button
        title={title}
        onClick={() => {
          edit(list[0] || fresh());
          show(true);
        }}
      >
        <AlarmClock />
        {title}
      </button>
      {open && (
        <Modal small title={title} close={close}>
          <div className="wdConfig waManager">
            <div className="row">
              <AlarmClock />
              <strong className="grow">{title}</strong>
              <button
                onClick={() =>
                  monitor.test(
                    t("这是一条测试提醒", "Test reminder"),
                    t(
                      "提醒弹窗可以正常显示。此测试不会更改已设置的提醒。",
                      "Popup works. Your saved reminders have not changed.",
                    ),
                  )
                }
              >
                <BellRing />
                {t("测试提醒", "Test reminder")}
              </button>
              <Minimize />
              <button
                disabled={busy}
                title={t("关闭", "Close")}
                onClick={close}
              >
                <X />
              </button>
            </div>
            <div className="wdAlarmWorkspace">
              <aside className="wdAlarmSide">
                <div className="row waActions">
                  <strong className="grow">
                    {t("提醒列表", "Reminders")} · {cards.length}
                  </strong>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={startNew}
                  >
                    <Plus />
                    {t("新增", "New")}
                  </button>
                </div>
                <div className="wdAlarmList">
                  {!cards.length && (
                    <div className="wdAlarmEmpty">
                      <BellRing />
                      <p>{t("还没有提醒", "No reminders yet")}</p>
                    </div>
                  )}
                  {cards.map((a) => (
                    <div
                      className="wdAlarmRow row"
                      ref={draft.id === a.id ? selectedRow : null}
                      data-selected={draft.id === a.id}
                      data-active={!a.id || (a.enabled && !past(a))}
                      data-draft={!a.id}
                      key={a.id || "draft"}
                    >
                      <button
                        disabled={busy}
                        className="grow wdAlarmEdit"
                        title={a.title}
                        aria-current={draft.id === a.id ? "true" : undefined}
                        onClick={() =>
                          a.id ? select(a) : titleInput.current?.focus()
                        }
                      >
                        <span className="wdAlarmBadge" data-repeat={a.repeat}>
                          {a.repeat
                            ? t("周期", "Recurring")
                            : t("一次性", "Once")}
                        </span>
                        <time dateTime={a.time}>{a.time}</time>
                        <span className="wdAlarmTitle">
                          {a.title.trim() ||
                            t("未命名提醒", "Untitled reminder")}
                        </span>
                        <small className="wdAlarmSchedule">
                          {scheduleLabel(a)}
                        </small>
                      </button>
                      {!a.id ? (
                        <small className="muted">
                          {t("未保存", "Unsaved")}
                        </small>
                      ) : (
                        <>
                          {past(a) ? (
                            <small className="muted">
                              {t("已到期", "Expired")}
                            </small>
                          ) : (
                            <button
                              role="switch"
                              aria-label={a.title}
                              aria-checked={a.enabled}
                              className="wjReport"
                              disabled={busy}
                              onClick={() =>
                                save(
                                  list.map((x) =>
                                    x === a
                                      ? {
                                          ...x,
                                          enabled: !x.enabled,
                                          created: Date.now(),
                                        }
                                      : x,
                                  ),
                                )
                              }
                            >
                              <span />
                            </button>
                          )}
                          <button
                            title={t("删除", "Delete")}
                            disabled={busy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  t("删除提醒：", "Delete reminder: ") +
                                    a.title +
                                    "？",
                                )
                              ) {
                                const remaining = list.filter(
                                  (x) => x.id !== a.id,
                                );
                                save(
                                  remaining,
                                  draft.id === a.id
                                    ? remaining[
                                        Math.min(
                                          list.indexOf(a),
                                          remaining.length - 1,
                                        )
                                      ] || fresh()
                                    : null,
                                );
                              }
                            }}
                          >
                            <Trash2 />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </aside>
              <section className="wdAlarmEditor">
                <form key={draft.id || "new"} onSubmit={submit}>
                  <fieldset disabled={busy}>
                    <div className="waFields">
                      <div className="waInfo">
                        <label>
                          {t("提醒标题", "Title")}
                          <input
                            required
                            ref={titleInput}
                            autoFocus={!draft.id}
                            maxLength={100}
                            value={draft.title}
                            onChange={(e) => patch({ title: e.target.value })}
                          />
                        </label>
                        <div className="row waOptions">
                          {[true, false].map((v) => (
                            <button
                              type="button"
                              className="grow"
                              key={String(v)}
                              aria-pressed={draft.repeat === v}
                              onClick={() => patch({ repeat: v })}
                            >
                              {v ? t("周期性", "Weekly") : t("一次性", "Once")}
                            </button>
                          ))}
                        </div>
                        <label className="wdAlarmDetails">
                          {t("事项明细（选填）", "Details (optional)")}
                          <textarea
                            rows={8}
                            placeholder={t("无明细", "No details")}
                            value={draft.detail ?? ""}
                            onChange={(e) => patch({ detail: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="waSchedule">
                        <AlarmTime
                          {...{
                            time: draft.time,
                            repeat: draft.repeat,
                            patch,
                            t,
                          }}
                        />
                        {!draft.repeat && (
                          <AlarmDate
                            key={draft.date}
                            {...{ date: draft.date, patch, t }}
                          />
                        )}
                        {draft.repeat && (
                          <div className="row waRepeat">
                            <strong className="grow">
                              {t("重复日期", "Repeat on")}
                            </strong>
                            {[
                              [week, t("每天", "Daily")],
                              [week.slice(0, 5), t("工作日", "Weekdays")],
                              [week.slice(5), t("周末", "Weekend")],
                            ].map(([days, name]) => (
                              <button
                                key={name}
                                type="button"
                                onClick={() => patch({ days })}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        )}
                        {draft.repeat && (
                          <div className="waWeek">
                            {week.map((d) => (
                              <button
                                type="button"
                                key={d}
                                aria-pressed={draft.days.includes(d)}
                                onClick={() =>
                                  patch({
                                    days: draft.days.includes(d)
                                      ? draft.days.filter((x) => x !== d)
                                      : [...draft.days, d],
                                  })
                                }
                              >
                                {t("周", "") + labels[d]}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="row wdAlarmButtons">
                          {dirty && draft.id && !error && (
                            <small className="muted grow">
                              {t("未保存", "Unsaved")}
                            </small>
                          )}
                          {error && (
                            <small className="grow" role="alert">
                              {error}
                            </small>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              edit(
                                list.find(
                                  (a) =>
                                    a.id === (draft.id || previousId.current),
                                ) ||
                                  list[0] ||
                                  fresh(),
                              )
                            }
                          >
                            {draft.id
                              ? t("重置", "Reset")
                              : t("取消", "Cancel")}
                          </button>
                          <button className="grow primary">
                            {t("保存并启用", "Save and enable")}
                          </button>
                        </div>
                      </div>
                    </div>
                  </fieldset>
                </form>
              </section>
            </div>
            <footer className="row muted">
              <small className="grow" role="status">
                {status === "starting"
                  ? t("正在连接提醒服务…", "Connecting…")
                  : status === "online"
                    ? t("提醒服务已连接", "Reminder service connected")
                    : t(
                        "仅本地提醒，锁定后不可用。请彻底退出并重启 DSH。",
                        "Local only while unlocked. Restart DSH.",
                      )}
              </small>

              <small>
                {t(
                  "按本机时间提醒，需保持 DSH 打开。",
                  "Uses local time while DSH is open.",
                )}
                {status === "online" &&
                  t("锁定时也会显示标题。", " Titles appear even when locked.")}
              </small>
            </footer>
          </div>
        </Modal>
      )}
    </>
  );
}

// A native modal makes everything outside it inert, including shell overlays.
function Notification({ children, close, label, handling }) {
  const [entering, setEntering] = useState(true);
  const [target, setTarget] = useState(document.body);
  useLayoutEffect(() => {
    function sync() {
      setTarget(
        Array.from(document.querySelectorAll("dialog[open]")).at(-1) ||
          document.body,
      );
    }
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    sync();
    return () => observer.disconnect();
  }, []);
  return createPortal(
    <div
      className="wdAlarmDock"
      data-entering={entering}
      data-handling={handling}
      onPointerEnter={() => setEntering(false)}
      onFocusCapture={() => setEntering(false)}
      onAnimationEnd={(e) => {
        if (e.animationName === "waEnter") setEntering(false);
      }}
    >
      <aside
        className="wd waAlert"
        aria-label={label}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
        }}
      >
        {children}
      </aside>
    </div>,
    target,
  );
}
export function AlarmOverlay({ store, locale, styles }) {
  const [handling, handle] = useState(false),
    [failed, fail] = useState(false);
  useSyncExternalStore(store.subscribe, store.snapshot);
  const monitor = store.alarmMonitor;
  const { queue } = useSyncExternalStore(monitor.subscribe, monitor.snapshot);
  const current = queue[0];
  const processing = useRef(null);
  const [detail, setDetail] = useState(null);
  const unlocked = ["ready", "saving", "failed"].includes(store.status);
  useLayoutEffect(() => {
    if (!unlocked) setDetail(null);
  }, [unlocked]);
  if (!current) return null;
  const t = (z, e) => (locale.getLocale().active.startsWith("zh") ? z : e);
  const item = current.test
    ? current
    : unlocked && store.get("alarms", []).find((a) => a.id === current.id);
  function close() {
    processing.current = null;
    setDetail(null);
    monitor.close();
    handle(false);
    fail(false);
  }
  async function readDetail() {
    if (current.test || !["ready", "saving", "failed"].includes(store.status))
      return;
    const text =
      store.get("alarms", []).find((a) => a.id === current.id)?.detail ??
      (await store.alarmDetail(current.key));
    if (processing.current === current) setDetail(text);
  }
  async function process() {
    fail(false);
    try {
      processing.current = current;
      if (!current.test) await store.check();
      await readDetail();
      if (processing.current === current) handle(true);
    } catch {
      if (processing.current === current) fail(true);
    }
  }
  async function unlock(e) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get("password");
    e.currentTarget.reset();
    await store.open(password);
    try {
      await readDetail();
    } catch {
      fail(true);
      return;
    }
    if (processing.current === current)
      fail(!["ready", "saving", "failed"].includes(store.status));
  }
  return (
    <Notification
      key={current.key}
      handling={handling}
      label={t("定时提醒", "Reminder")}
      close={close}
    >
      <style>{styles}</style>
      <header>
        <AlarmClock />
        <span>{t("定时提醒", "Reminder")}</span>
        <button type="button" aria-label={t("关闭", "Close")} onClick={close}>
          <X />
        </button>
      </header>
      <h2 role="alert">{current.title}</h2>
      {!handling ? (
        <div className="row">
          <button onClick={close}>{t("忽略", "Ignore")}</button>
          <button className="primary" onClick={process}>
            {t("查看详情", "View details")}
          </button>
        </div>
      ) : unlocked || current.test ? (
        <>
          <div className="waDetail">
            {(detail ?? item?.detail)?.trim() || t("无明细", "No details")}
          </div>
          <button className="primary" onClick={close}>
            {t("关闭", "Close")}
          </button>
        </>
      ) : (
        <form onSubmit={unlock}>
          <label>
            {t("请解锁工作空间查看明细", "Unlock workspace to view details")}
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
            />
          </label>
          <div className="row">
            <button type="button" onClick={close}>
              {t("取消", "Cancel")}
            </button>
            <button className="primary">{t("解锁", "Unlock")}</button>
          </div>
        </form>
      )}
      {failed && (
        <small role="alert">
          {t(
            "无法查看，请检查连接或密码后重试。",
            "Check your connection or password and try again.",
          )}
        </small>
      )}
    </Notification>
  );
}
