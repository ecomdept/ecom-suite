import { BarChart3, TrendingUp } from "lucide-react";

type MonthPoint = { label: string; used: number; capacity: number };

export function ClientMonthlyReport({ points }: { points: MonthPoint[] }) {
  const maximum = Math.max(1, ...points.map((point) => Math.max(point.used, point.capacity)));
  const total = points.reduce((sum, point) => sum + point.used, 0);
  const capacity = points.at(-1)?.capacity ?? 0;
  const capacityOffset = capacity > 0 ? (capacity / maximum) * 100 : null;

  return (
    <section aria-labelledby="delivery-trend-heading" className="rounded-2xl border border-stone-200 bg-surface p-5 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Reports</p>
          <h2 className="font-display mt-2 text-3xl" id="delivery-trend-heading">Six-month delivery trend</h2>
          <p className="mt-2 text-sm text-slate-500">Hours delivered each month{capacity > 0 ? ` against your ${capacity.toFixed(0)}h monthly retainer` : ""}.</p>
        </div>
        <span className="grid size-11 place-items-center rounded-xl bg-pink-50 text-pink-600"><BarChart3 aria-hidden="true" className="size-5" /></span>
      </div>

      <div aria-hidden="true" className="relative mt-8 grid h-52 grid-cols-6 items-end gap-3 border-b border-stone-200 px-1">
        {capacityOffset !== null && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-400" style={{ bottom: `${capacityOffset}%` }}>
            <span className="absolute -top-5 right-0 bg-surface pl-1 text-[10px] font-medium text-slate-500">Retainer {capacity.toFixed(0)}h</span>
          </div>
        )}
        {points.map((point, index) => {
          const height = point.used > 0 ? Math.max(2, (point.used / maximum) * 100) : 0;
          const over = capacity > 0 && point.used > point.capacity;
          return (
            <div className="flex h-full flex-col justify-end" key={point.label}>
              <div className="relative flex-1">
                <div
                  className={`absolute inset-x-0 bottom-0 origin-bottom animate-grow-y rounded-t-md ${over ? "bg-amber-500" : "bg-pink-500"}`}
                  style={{ height: `${height}%`, animationDelay: `${index * 60}ms` }}
                />
                <span className="absolute inset-x-0 text-center text-[10px] font-semibold tabular-nums text-slate-600" style={{ bottom: `calc(${height}% + 4px)` }}>{point.used > 0 ? `${point.used.toFixed(1)}h` : "—"}</span>
              </div>
              <p className="mt-2 truncate text-center text-[10px] text-slate-500">{point.label}</p>
            </div>
          );
        })}
      </div>

      <table className="sr-only">
        <caption>Hours delivered per month</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">Hours delivered</th><th scope="col">Retainer hours</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.label}><th scope="row">{point.label}</th><td>{point.used.toFixed(1)}</td><td>{point.capacity.toFixed(1)}</td></tr>)}</tbody>
      </table>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-slate-600"><TrendingUp aria-hidden="true" className="size-4 text-pink-600" />{total.toFixed(1)} hours across {points.length} months</span>
        <span className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-pink-500" />Delivered</span>
          {capacity > 0 && <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-amber-500" />Over retainer</span>}
        </span>
      </div>
    </section>
  );
}
