const pad = (n) => String(n).padStart(2, "0");
export function localMinute(now) {
  return {
    date: [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join(
      "-",
    ),
    time: pad(now.getHours()) + ":" + pad(now.getMinutes()),
  };
}
export function expiredOnce(item, now = Date.now()) {
  return (
    item?.repeat === false && Date.parse(item.date + "T" + item.time) <= now
  );
}
export function dueAlarms(items, after, now, seen) {
  const due = [];
  if (!Array.isArray(items)) return due;
  // Include delayed timer ticks, but never replay a whole day on startup.
  const start = Math.max(
    Math.floor(after / 60000),
    Math.floor(now / 60000) - 59,
  );
  for (let m = start; m <= Math.floor(now / 60000); m++) {
    const at = new Date(m * 60000),
      { date, time } = localMinute(at);
    for (const a of items) {
      if (
        !a?.enabled ||
        typeof a.id !== "string" ||
        typeof a.title !== "string" ||
        a.time !== time ||
        a.created > at.getTime()
      )
        continue;
      if (a.repeat ? !a.days?.includes?.(at.getDay()) : a.date !== date)
        continue;
      const key = date + ":" + time + ":" + a.id;
      if (seen.has(key)) continue;
      seen.add(key);
      due.push({ id: a.id, title: a.title, key });
    }
  }
  return due;
}
