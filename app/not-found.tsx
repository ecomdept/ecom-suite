import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-canvas px-5 text-slate-950">
      <div className="max-w-md animate-fade-up text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-pink-50 text-brand">
          <Compass aria-hidden="true" className="size-6" />
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-brand">404</p>
        <h1 className="mt-2 text-3xl">This page isn’t available</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">It may have moved, been archived, or your account may not have access to it.</p>
        <Button asChild className="mt-6"><Link href="/dashboard">Back to dashboard</Link></Button>
      </div>
    </main>
  );
}
