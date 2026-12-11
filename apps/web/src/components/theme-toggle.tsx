"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";

type Theme = "light" | "dark";

const themeListeners = new Set<() => void>();

function resolveTheme(): Theme {
  const stored = localStorage.getItem("theme");
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

function subscribeTheme(onStoreChange: () => void) {
  themeListeners.add(onStoreChange);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystemChange = () => {
    if (localStorage.getItem("theme")) return;
    onStoreChange();
  };
  mq.addEventListener("change", onSystemChange);
  return () => {
    themeListeners.delete(onStoreChange);
    mq.removeEventListener("change", onSystemChange);
  };
}

function getThemeSnapshot(): Theme {
  return resolveTheme();
}

function setThemePreference(theme: Theme) {
  localStorage.setItem("theme", theme);
  applyTheme(theme);
  themeListeners.forEach((listener) => listener());
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    () => "light" as Theme,
  );
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  if (!mounted) {
    return (
      <button
        type="button"
        aria-label="Cambiar tema"
        className="btn btn--icon"
      />
    );
  }

  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setThemePreference(next)}
      className="btn btn--icon"
      aria-label={theme === "dark" ? "Modo claro" : "Modo oscuro"}
      title={theme === "dark" ? "Modo claro" : "Modo oscuro"}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}
