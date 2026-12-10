import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { NEXT_ACTION_TONE_CLASSES, type NextAction } from "@/lib/projects/ticket-meta";
import { cn } from "@/lib/utils";

export type NextActionItem = { id: string; href: string; title: string; context?: string | null; action: NextAction };

export function NextActionList({ items, empty }: { items: NextActionItem[]; empty: string }) {
  if (!items.length) return <p className="rounded-xl border border-dashed border-stone-300 px-4 py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="stagger divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-sm">
      {items.map((item) => (
        <li key={item.id}>
          <Link className="group flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 outline-none transition-colors hover:bg-stone-50 focus-visible:bg-stone-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-nowrap sm:px-5" href={item.href}>
            <span className="min-w-0 basis-full sm:basis-auto sm:flex-1">
              <span className="block truncate text-sm font-medium">{item.title}</span>
              {item.context && <span className="block truncate text-xs text-slate-500">{item.context}</span>}
            </span>
            {item.action.stale && <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"><AlertTriangle aria-hidden="true" className="size-3" />{item.action.idleDays}d idle</span>}
            <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1", NEXT_ACTION_TONE_CLASSES[item.action.tone])}>{item.action.label}</span>
            <ArrowRight aria-hidden="true" className="hidden size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 sm:block" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Stale first, then work that is ours to do, then waiting on the client. */
export function rankNextActions<T extends { action: NextAction }>(items: T[]) {
  const toneRank = { action: 0, waiting: 1, progress: 2, done: 3 } as const;
  return [...items].sort((left, right) => Number(right.action.stale) - Number(left.action.stale) || toneRank[left.action.tone] - toneRank[right.action.tone] || right.action.idleDays - left.action.idleDays);
}
