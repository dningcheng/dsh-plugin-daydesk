// A legacy journal is one entry, even if it contains paragraphs. When an older
// client edited the compatibility string, prefer that text over stale rows.
export function entriesFor({ logs, log }) {
  if (
    Array.isArray(logs) &&
    logs.every((v) => typeof v === "string") &&
    (log == null || log === logs.join("\n"))
  )
    return logs;
  return typeof log === "string" && log.trim() ? [log] : [];
}

export function withEntries(day, logs) {
  return {
    ...day,
    logs,
    log: logs.join("\n"),
    reported: logs.some((text) => text.trim()) && day.reported === true,
  };
}

// Null means no indicator. Status always reflects the full day, not search results.
export function dayStatus(day) {
  return {
    tasks: day.tasks.length
      ? day.tasks.every((item) => item.done === true)
      : null,
    report: entriesFor(day).some((text) => text.trim())
      ? day.reported === true
      : null,
  };
}

export function matchesFor(day, query, { tasks = true, logs = true } = {}) {
  const needle = query.trim().toLowerCase();
  if (!needle) return { tasks: day.tasks, logs: entriesFor(day) };
  const includes = (s) => s.toLowerCase().includes(needle);
  return {
    tasks: tasks
      ? day.tasks.filter((task) =>
          includes(`${task.title} ${task.detail || ""}`),
        )
      : [],
    logs: logs ? entriesFor(day).filter(includes) : [],
  };
}

export function confirmKey(event) {
  return (
    event.key === "Enter" &&
    !event.shiftKey &&
    !event.repeat &&
    !event.nativeEvent?.isComposing &&
    !event.isComposing &&
    event.nativeEvent?.keyCode !== 229 &&
    event.keyCode !== 229
  );
}

export function numberedLogs(rows) {
  return rows.map((text, i) => `${i + 1}.${text}`).join("\n");
}
export function adjacentDate(date, step) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + step,
    12,
  );
}
