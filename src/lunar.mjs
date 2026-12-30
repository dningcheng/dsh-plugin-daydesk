const lunar = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
  month: "long",
  day: "numeric",
});
export function lunarLabel(date) {
  const parts = lunar.formatToParts(date);
  const month = parts.find((x) => x.type === "month").value;
  const n = Number(parts.find((x) => x.type === "day").value);
  return month.replace(/十一月$/, "冬月").replace(/十二月$/, "腊月") + lunarDay(n);
}
function lunarDay(n) {
  if (n === 10) return "初十";
  if (n === 20) return "二十";
  if (n === 30) return "三十";
  return "初十廿"[Math.floor(n / 10)] + "〇一二三四五六七八九"[n % 10];
}
