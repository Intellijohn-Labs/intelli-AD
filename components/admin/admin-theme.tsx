"use client";

import { Moon, Sun } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { THEME_STORAGE_KEY } from "@/components/theme-provider";

/** The admin panel keeps its own light / dark choice, separate from the customer site's theme. */
export const ADMIN_THEME_KEY = "intelli_ad_admin_theme";
/**
 * Runs before the admin content paints (rendered by the server layout) so a saved admin theme is on <html> with no flash.
 * If nothing is saved the admin simply inherits whatever the site theme already applied.
 */
export const ADMIN_THEME_INIT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(ADMIN_THEME_KEY)});if(t==="dark"||t==="light"){var e=document.documentElement;e.classList.toggle("dark",t==="dark");e.style.colorScheme=t}}catch(_){}`;

type Mode = "light" | "dark";
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const Ctx = createContext<{ mode: Mode; mounted: boolean; toggle: () => void } | null>(null);

function apply(mode: Mode) {
  const el = document.documentElement, style = document.createElement("style");
  style.appendChild(document.createTextNode("*,*::before,*::after{transition:none!important}")); // switch without animating every element
  document.head.appendChild(style);
  el.classList.toggle("dark", mode === "dark");
  el.style.colorScheme = mode;
  window.getComputedStyle(document.body);
  window.setTimeout(() => style.remove(), 1);
}
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

/** Applies the saved admin theme while the admin panel is open and puts the site's own theme back when you leave it. */
export function AdminThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("light");
  const [mounted, setMounted] = useState(false);

  useIsoLayoutEffect(() => {
    const saved = read(ADMIN_THEME_KEY);
    const m: Mode = saved === "dark" || saved === "light" ? saved : document.documentElement.classList.contains("dark") ? "dark" : "light";
    if (saved === "dark" || saved === "light") apply(m);
    setMode(m); setMounted(true);
    return () => {
      // Leaving /admin: back to the customer-site theme.
      const site = read(THEME_STORAGE_KEY) ?? "light";
      apply(site === "dark" || (site === "system" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
    };
  }, []);

  const toggle = useCallback(() => {
    setMode((cur) => {
      const next: Mode = cur === "dark" ? "light" : "dark";
      apply(next);
      try { localStorage.setItem(ADMIN_THEME_KEY, next); } catch { /* storage unavailable: the choice lasts for this visit */ }
      return next;
    });
  }, []);
  const value = useMemo(() => ({ mode, mounted, toggle }), [mode, mounted, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Sun / Moon button for the admin header. */
export function AdminThemeToggle() {
  const c = useContext(Ctx);
  if (!c) return null;
  const dark = c.mounted && c.mode === "dark";
  return (
    <button type="button" onClick={c.toggle} aria-pressed={dark} aria-label={dark ? "Switch admin panel to light mode" : "Switch admin panel to dark mode"} title={dark ? "Light mode" : "Dark mode"}
      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-100 transition-colors hover:bg-white/10">
      {dark ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
      <span className="hidden sm:inline">{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
