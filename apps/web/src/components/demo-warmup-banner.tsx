"use client";

import type { ApiWarmupPhase } from "@/hooks/use-api-warmup";
import { btnSecondaryClasses } from "@/lib/ui-styles";

interface DemoWarmupBannerProps {
  phase: ApiWarmupPhase;
  onRetry: () => void;
}

export function DemoWarmupBanner({ phase, onRetry }: DemoWarmupBannerProps) {
  if (phase === "ready") {
    return null;
  }

  if (phase === "offline") {
    return (
      <div
        className="notice notice--warning mb-6"
        role="status"
      >
        <p className="font-extrabold">La demo no está disponible en este momento</p>
        <p className="mt-1 text-muted">
          Inténtalo de nuevo en unos minutos.
        </p>
        <button
          type="button"
          onClick={() => void onRetry()}
          className={`mt-3 ${btnSecondaryClasses}`}
        >
          Reintentar conexión
        </button>
      </div>
    );
  }

  return (
    <div
      className="notice mb-6"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-block h-4 w-4 shrink-0 border-2 border-accent border-t-transparent motion-safe:animate-spin"
          aria-hidden
        />
        <div>
          <p className="font-extrabold">Iniciando servidor de la demo…</p>
          <p className="mt-1 text-muted">
            Suele tardar unos 15 segundos la primera vez.
          </p>
        </div>
      </div>
    </div>
  );
}
