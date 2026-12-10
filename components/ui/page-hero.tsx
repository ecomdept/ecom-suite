import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHero({ eyebrow, title, description, actions, children, className }: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("relative isolate animate-fade-up overflow-hidden rounded-[2rem] bg-ink px-6 py-8 text-white shadow-[0_24px_70px_rgba(23,23,23,0.16)] sm:px-9 sm:py-10", className)}>
      <div aria-hidden="true" className="absolute -right-16 -top-28 -z-10 size-72 rounded-full bg-brand opacity-20 blur-[90px]" />
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div className="min-w-0">
          {eyebrow && <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-soft">{eyebrow}</p>}
          <h1 className="mt-4 text-4xl leading-none sm:text-6xl">{title}</h1>
          {description && <p className="mt-4 max-w-2xl text-sm leading-6 text-white/65">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
