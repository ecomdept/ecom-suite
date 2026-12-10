import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

const tones = {
  default: { card: "border-stone-200 bg-surface", label: "text-slate-500", value: "", icon: "bg-stone-100 text-slate-600" },
  dark: { card: "border-ink bg-ink text-white", label: "text-white/65", value: "", icon: "bg-brand text-white" },
  danger: { card: "border-red-200 bg-red-50", label: "text-red-700", value: "text-red-700", icon: "bg-red-100 text-red-700" },
  warning: { card: "border-amber-200 bg-amber-50", label: "text-amber-800", value: "text-amber-900", icon: "bg-amber-100 text-amber-700" },
  success: { card: "border-stone-200 bg-surface", label: "text-slate-500", value: "", icon: "bg-emerald-50 text-emerald-600" },
  brand: { card: "border-stone-200 bg-surface", label: "text-slate-500", value: "", icon: "bg-pink-50 text-pink-600" },
  info: { card: "border-stone-200 bg-surface", label: "text-slate-500", value: "", icon: "bg-blue-50 text-blue-600" },
} as const;

export function StatCard({ label, value, hint, icon: Icon, tone = "default", href, linkLabel }: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: keyof typeof tones;
  href?: string;
  linkLabel?: string;
}) {
  const styles = tones[tone];
  return (
    <article className={cn("min-w-0 rounded-2xl border p-4 shadow-sm sm:p-5", styles.card)}>
      {Icon && <span className={cn("mb-4 grid size-10 place-items-center rounded-xl sm:mb-5", styles.icon)}><Icon aria-hidden="true" className="size-5" /></span>}
      <p className={cn("text-sm", styles.label)}>{label}</p>
      <p className={cn("mt-1 truncate text-2xl font-semibold tabular-nums sm:text-3xl", styles.value)}>{value}</p>
      {hint && <p className={cn("mt-2 text-xs", tone === "dark" ? "text-white/65" : "text-slate-500")}>{hint}</p>}
      {href && linkLabel && (
        <Link className={cn("group mt-4 inline-flex items-center gap-1 text-xs font-medium", tone === "dark" ? "text-pink-300 hover:text-pink-200" : "text-pink-600 hover:text-pink-500")} href={href}>
          {linkLabel}<ArrowRight aria-hidden="true" className="size-3 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </article>
  );
}
