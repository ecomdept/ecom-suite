"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-svh place-items-center bg-canvas px-5 text-slate-950">
      <div className="max-w-md animate-fade-up text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-red-50 text-red-600">
          <TriangleAlert aria-hidden="true" className="size-6" />
        </span>
        <h1 className="mt-5 text-3xl">Something went wrong</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">The page could not be loaded. Try again, or head back to your dashboard.</p>
        {error.digest && <p className="mt-2 font-mono text-xs text-slate-500">Reference {error.digest}</p>}
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={reset}><RotateCcw aria-hidden="true" />Try again</Button>
          <Button asChild variant="outline"><Link href="/dashboard">Dashboard</Link></Button>
        </div>
      </div>
    </main>
  );
}
