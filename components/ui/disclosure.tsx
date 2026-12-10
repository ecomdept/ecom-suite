import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Disclosure({ title, meta, icon, children, defaultOpen, className }: { title: ReactNode; meta?: ReactNode; icon?: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  return (
    <details className={cn("disclosure group", className)} open={defaultOpen}>
      <summary className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-surface px-5 py-3.5 text-sm font-semibold shadow-sm outline-none transition-colors hover:border-stone-300 focus-visible:ring-2 focus-visible:ring-ring group-open:rounded-b-md">
        {icon}
        <span className="min-w-0 flex-1">{title}</span>
        {meta && <span className="text-xs font-normal text-slate-500">{meta}</span>}
        <ChevronDown aria-hidden="true" className="disclosure-chevron size-4 shrink-0 text-slate-500" />
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}
