import { BarChart3, TrendingUp } from "lucide-react";

type MonthPoint = { label: string; used: number; base: number; rollover: number };

export function ClientMonthlyReport({ points }: { points: MonthPoint[] }) {
  const maximum = Math.max(1, ...points.map((point) => Math.max(point.used, point.base + point.rollover)));
  const total = points.reduce((sum, point) => sum + point.used, 0);
  const current = points.at(-1);
  const hasRetainer = points.some((point) => point.base > 0);
  const hasRollover = points.some((point) => point.rollover > 0);

  return (
    <section aria-labelledby="delivery-trend-heading" className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Reports</p>
          <h2 className="font-display mt-2 text-3xl" id="delivery-trend-heading">Six-month delivery trend</h2>
          <p className="mt-2 text-sm text-slate-500">
            Hours delivered each month against that month&rsquo;s available retainer
            {current && current.base > 0 ? ` (this month: ${current.base.toFixed(0)}h retainer${current.rollover > 0 ? ` + ${current.rollover.toFixed(1)}h carried over` : ""})` : ""}.
          </p>
        </div>
        <span className="grid size-11 place-items-center rounded-xl bg-pink-50 text-pink-600"><BarChart3 aria-hidden="true" className="size-5" /></span>
      </div>

      <div aria-hidden="true" className="mt-8 grid h-52 grid-cols-6 items-end gap-3 border-b border-stone-200 px-1">
        {points.map((point, index) => {
          const capacity = point.base + point.rollover;
          const height = point.used > 0 ? Math.max(2, (point.used / maximum) * 100) : 0;
          const over = capacity > 0 && point.used > capacity;
          return (
            <div className="flex h-full flex-col justify-end" key={point.label}>
              <div className="relative flex-1">
                {point.base > 0 && <div className="absolute inset-x-0 bottom-0 rounded-t-md bg-stone-100" style={{ height: `${(point.base / maximum) * 100}%` }} />}
                {point.rollover > 0 && <div className="absolute inset-x-0 rounded-t-md bg-emerald-100" style={{ bottom: `${(point.base / maximum) * 100}%`, height: `${(point.rollover / maximum) * 100}%` }} />}
                <div
                  className={`absolute inset-x-1.5 bottom-0 origin-bottom animate-grow-y rounded-t-md ${over ? "bg-amber-500" : "bg-pink-500"}`}
                  style={{ height: `${height}%`, animationDelay: `${index * 60}ms` }}
                />
                <span className="absolute inset-x-0 text-center text-[10px] font-semibold tabular-nums text-slate-600" style={{ bottom: `calc(${Math.max(height, (capacity / maximum) * 100)}% + 4px)` }}>{point.used > 0 ? `${point.used.toFixed(1)}h` : "—"}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-2 grid grid-cols-6 gap-3 px-1">
        {points.map((point) => (
          <div className="min-w-0 text-center" key={point.label}>
            <p className="truncate text-[10px] text-slate-500">{point.label}</p>
            {point.base > 0 && <p className="truncate text-[10px] tabular-nums text-slate-500">{point.base.toFixed(0)}h{point.rollover > 0 && <span className="text-emerald-700"> + {point.rollover.toFixed(1)}h</span>}</p>}
          </div>
        ))}
      </div>

      <table className="sr-only">
        <caption>Hours delivered per month against available retainer</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">Hours delivered</th><th scope="col">Retainer hours</th><th scope="col">Carried-over hours</th><th scope="col">Total available</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.label}><th scope="row">{point.label}</th><td>{point.used.toFixed(1)}</td><td>{point.base.toFixed(1)}</td><td>{point.rollover.toFixed(1)}</td><td>{(point.base + point.rollover).toFixed(1)}</td></tr>)}</tbody>
      </table>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-slate-600"><TrendingUp aria-hidden="true" className="size-4 text-pink-600" />{total.toFixed(1)} hours across {points.length} months</span>
        <span className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-pink-500" />Delivered</span>
          {hasRetainer && <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-stone-200" />Retainer</span>}
          {hasRollover && <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-emerald-200" />Carried over</span>}
          {hasRetainer && <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-amber-500" />Over available</span>}
        </span>
      </div>
    </section>
  );
}
