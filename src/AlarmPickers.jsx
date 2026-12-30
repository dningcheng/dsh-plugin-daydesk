import React, { useState, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  CalendarDays,
  Clock3,
} from "lucide-react";
import { keyOf, monthDays, shift } from "./dates.js";
import { localMinute } from "../alarms.js";

export function AlarmDate({ date, patch, t }) {
  const today = new Date(),
    now = keyOf(today),
    year = today.getFullYear();
  const [page, go] = useState(() =>
    shift(new Date((date < now ? now : date) + "T12:00"), 0),
  );
  const y = page.getFullYear(),
    m = page.getMonth();
  function choose(d) {
    patch({ date: keyOf(d) });
    go(shift(d, 0));
  }
  return (
    <section className="waDate" aria-label={t("提醒日期", "Date")}>
      <div className="row">
        <CalendarDays />
        <strong className="grow">{date}</strong>
        {t(["今天", "明天", "后天"], ["Today", "Tomorrow", "In 2 days"]).map(
          (name, i) => {
            const d = new Date(year, today.getMonth(), today.getDate() + i, 12);
            return (
              <button
                type="button"
                key={i}
                aria-pressed={date === keyOf(d)}
                onClick={() => choose(d)}
              >
                {name}
              </button>
            );
          },
        )}
      </div>
      <div className="row waMonthNav">
        <button
          type="button"
          aria-label={t("上个月", "Previous month")}
          disabled={page <= shift(today, 0)}
          onClick={() => go(shift(page, -1))}
        >
          <ChevronLeft />
        </button>
        <select
          aria-label={t("年份", "Year")}
          value={y}
          onChange={(e) => {
            const n = Number(e.target.value);
            go(
              new Date(
                n,
                n === year ? Math.max(m, today.getMonth()) : m,
                1,
                12,
              ),
            );
          }}
        >
          {Array.from({ length: Math.max(y - year + 2, 11) }, (_, i) => (
            <option key={i} value={year + i}>
              {year + i}
              {t("年", "")}
            </option>
          ))}
        </select>
        <select
          aria-label={t("月份", "Month")}
          value={m}
          onChange={(e) => go(shift(page, Number(e.target.value) - m))}
        >
          {Array.from({ length: 12 }, (_, i) => (
            <option
              key={i}
              value={i}
              disabled={y === year && i < today.getMonth()}
            >
              {t(
                i + 1 + "月",
                new Date(y, i, 1).toLocaleString("en", { month: "short" }),
              )}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={t("下个月", "Next month")}
          onClick={() => go(shift(page, 1))}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="waDates">
        {t(
          ["一", "二", "三", "四", "五", "六", "日"],
          ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
        ).map((day) => (
          <small key={day}>{day}</small>
        ))}
        {monthDays(page).map((d) => {
          const k = keyOf(d);
          return (
            <button
              type="button"
              key={k}
              aria-label={k}
              disabled={k < now}
              aria-current={k === now ? "date" : undefined}
              aria-pressed={k === date}
              className={d.getMonth() !== m ? "muted" : ""}
              onClick={() => choose(d)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </section>
  );
}
const pad = (n) => String(n).padStart(2, "0");
export function AlarmTime({ time, repeat, patch, t }) {
  const minute = useRef(null),
    parts = time.split(":");
  function change(i, v) {
    const next = [...parts];
    next[i] = v;
    patch({ time: next.join(":") });
  }
  function step(i, n) {
    const limit = i ? 60 : 24;
    change(i, pad((Number(parts[i]) + limit + n) % limit));
  }
  return (
    <section className="waTime">
      <div className="row">
        <Clock3 />
        <strong>{t("提醒时间", "Time")}</strong>
        <small className="muted">{t("24 小时制", "24-hour")}</small>
      </div>
      <div className="waClock">
        {parts.map((part, i) => {
          const label = i ? t("分钟", "Minutes") : t("小时", "Hours"),
            max = i ? 59 : 23;
          return (
            <React.Fragment key={i}>
              {i === 1 && <b>:</b>}
              <div>
                <button
                  type="button"
                  aria-label={t("增加", "Increase ") + label}
                  onClick={() => step(i, 1)}
                >
                  <ChevronUp />
                </button>
                <input
                  aria-label={label}
                  ref={i ? minute : null}
                  required
                  pattern={i ? "[0-5]?[0-9]" : "([01]?[0-9]|2[0-3])"}
                  inputMode="numeric"
                  maxLength={2}
                  value={part}
                  placeholder="00"
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    const value = e.currentTarget.value;
                    if (value.length === 1) change(i, pad(value));
                  }}
                  onKeyDown={(e) => {
                    if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                      e.preventDefault();
                      step(i, e.key === "ArrowUp" ? 1 : -1);
                    }
                  }}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!/^\d{0,2}$/.test(v) || Number(v) > max) return;
                    change(i, v);
                    if (!i && v.length === 2) minute.current.focus();
                  }}
                />
                <button
                  type="button"
                  aria-label={t("减少", "Decrease ") + label}
                  onClick={() => step(i, -1)}
                >
                  <ChevronDown />
                </button>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div className="waShortcuts">
        {[0, 15, 30, 45].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={parts[1] === pad(n)}
            onClick={() => change(1, pad(n))}
          >
            :{pad(n)}
          </button>
        ))}
      </div>
      {!repeat && (
        <div className="waShortcuts">
          {[5, 15, 30, 60].map((n) => (
            <button
              type="button"
              key={n}
              onClick={() =>
                patch(localMinute(new Date(Date.now() + n * 60000)))
              }
            >
              {n + t(" 分钟后", " min later")}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
