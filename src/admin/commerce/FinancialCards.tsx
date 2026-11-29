import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import type { CommerceSnapshot } from "../../server/commerce/queries.server";
import { financials } from "../../domain/financials";
import { businessDate } from "../../domain/businessDate";
import { usd } from "./ui";
function Metric({
  name,
  data,
}: {
  name: keyof ReturnType<typeof financials>;
  data: CommerceSnapshot;
}) {
  const today = businessDate();
  const [period, setPeriod] = useState("month");
  const [from, setFrom] = useState(today.slice(0, 7) + "-01");
  const [to, setTo] = useState(today);
  const start =
    period === "today"
      ? today
      : period === "week"
        ? businessDate(new Date(Date.now() - 6 * 86400000))
        : period === "month"
          ? today.slice(0, 7) + "-01"
          : from;
  const end = period === "custom" ? to : today;
  const metrics = useFetcher<{
    values?: ReturnType<typeof financials>;
    from?: string;
    to?: string;
    error?: string;
  }>();
  const { load } = metrics;
  useEffect(() => {
    if (start <= end && (start !== data.report.from || end !== data.report.to))
      load(
        `/admin/financial-metrics?from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}`,
      );
  }, [start, end, data.report.from, data.report.to, load]);
  const current =
    metrics.data?.from === start && metrics.data.to === end
      ? metrics.data.values
      : start === data.report.from && end === data.report.to
        ? data.metrics
        : null;
  const value =
    name === "Liabilities" ? data.metrics.Liabilities : current?.[name];
  return (
    <article className="co-kpi">
      <div>
        <span>{name}</span>
        <select
          aria-label={`${name} period`}
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {["today", "week", "month", "custom"].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      <strong aria-busy={metrics.state !== "idle"}>
        {metrics.data?.error ||
          (start > end
            ? "Choose a valid range"
            : value === undefined
              ? "Loading…"
              : usd(value))}
      </strong>
      {period === "custom" && (
        <div className="co-two">
          <input
            aria-label={`${name} from`}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            aria-label={`${name} through`}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      )}
      <small>
        {name === "Liabilities"
          ? "Currently outstanding"
          : `${start} — ${end} · UTC journal dates`}
      </small>
    </article>
  );
}
export default function FinancialCards({ data }: { data: CommerceSnapshot }) {
  return (
    <div className="co-kpis co-financial-six">
      {(
        [
          "Sales",
          "Expenses",
          "Liabilities",
          "COGS",
          "Gross Profit",
          "Net Profit",
        ] as const
      ).map((name) => (
        <Metric name={name} data={data} key={name} />
      ))}
    </div>
  );
}
