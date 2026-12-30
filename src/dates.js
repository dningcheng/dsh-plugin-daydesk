export function keyOf(d) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}
export function shift(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
}
export function monthDays(d) {
  const start = shift(d, 0),
    offset = (start.getDay() + 6) % 7,
    count = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return Array.from(
    { length: Math.ceil((offset + count) / 7) * 7 },
    (_, i) => new Date(d.getFullYear(), d.getMonth(), 1 - offset + i, 12),
  );
}
