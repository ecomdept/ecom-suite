import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({ icon: Icon, title, description, action, className, iconClassName }: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <div className={cn("animate-fade-in px-6 py-12 text-center", className)}>
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-stone-100">
        <Icon aria-hidden="true" className={cn("size-6 text-slate-500", iconClassName)} />
      </span>
      <p className="mt-4 font-semibold">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
