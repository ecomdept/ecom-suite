import { Check } from "lucide-react";
import { CLIENT_PROGRESS_STEPS } from "@/lib/projects/ticket-meta";
import { cn } from "@/lib/utils";

export function ClientProgress({ index, compact }: { index: number; compact?: boolean }) {
  const percent = (index / (CLIENT_PROGRESS_STEPS.length - 1)) * 100;
  return (
    <div aria-label={`Progress: ${CLIENT_PROGRESS_STEPS[index]}, step ${index + 1} of ${CLIENT_PROGRESS_STEPS.length}`} role="img">
      <div className="relative h-1.5 overflow-hidden rounded-full bg-stone-200">
        <div className="progress-fill absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${Math.max(percent, 4)}%` }} />
      </div>
      {!compact && (
        <ol aria-hidden="true" className="mt-3 grid grid-cols-5 gap-1 text-[11px]">
          {CLIENT_PROGRESS_STEPS.map((step, stepIndex) => (
            <li className={cn("flex flex-col items-center gap-1 text-center first:items-start first:text-left last:items-end last:text-right", stepIndex <= index ? "font-semibold text-slate-950" : "text-slate-500")} key={step}>
              <span className={cn("grid size-4 place-items-center rounded-full", stepIndex < index ? "bg-brand text-white" : stepIndex === index ? cn("bg-brand", index < CLIENT_PROGRESS_STEPS.length - 1 && "pulse-dot") : "bg-stone-200")}>{stepIndex < index && <Check className="size-2.5" strokeWidth={3} />}</span>
              {step}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
