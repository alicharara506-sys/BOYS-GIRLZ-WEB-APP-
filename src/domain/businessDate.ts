// Calendar input defaults use the Lebanon business day. Accounting date filters
// retain their documented UTC reporting boundary.
export const BUSINESS_TIME_ZONE = "Asia/Beirut";
export function businessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (name: string) =>
    parts.find((p) => p.type === name)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
