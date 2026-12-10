"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

type ThemePreference = "light" | "dark" | "system";
const ORDER: ThemePreference[] = ["light", "dark", "system"];
const LABELS: Record<ThemePreference, string> = { light: "Light theme", dark: "Dark theme", system: "System theme" };
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  const stored = window.localStorage.getItem("theme");
  return stored === "light" || stored === "dark" ? stored : "system";
}

function applyPreference(preference: ThemePreference) {
  const dark = preference === "dark" || (preference === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystemChange = () => { if (readPreference() === "system") applyPreference("system"); };
  media.addEventListener("change", onSystemChange);
  return () => {
    listeners.delete(callback);
    media.removeEventListener("change", onSystemChange);
  };
}

export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as ThemePreference);
  const next = ORDER[(ORDER.indexOf(preference) + 1) % ORDER.length];
  const Icon = preference === "light" ? Sun : preference === "dark" ? Moon : Monitor;

  function cycle() {
    const update = () => {
      if (next === "system") window.localStorage.removeItem("theme");
      else window.localStorage.setItem("theme", next);
      applyPreference(next);
      listeners.forEach((listener) => listener());
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduced) document.startViewTransition(update);
    else update();
  }

  return (
    <Button aria-label={`${LABELS[preference]}. Switch to ${LABELS[next].toLowerCase()}`} className="size-9 border-white/15 bg-white/[0.07] text-white/70 shadow-none hover:bg-white/15 hover:text-white" onClick={cycle} size="icon" title={LABELS[preference]} type="button" variant="outline">
      <Icon aria-hidden="true" className="size-4 animate-scale-in" key={preference} />
    </Button>
  );
}
