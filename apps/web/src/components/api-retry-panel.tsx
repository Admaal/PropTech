"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { pingApiHealth } from "@/lib/api-health";
import { btnSecondaryClasses } from "@/lib/ui-styles";

interface ApiRetryPanelProps {
  message?: string;
}

export function ApiRetryPanel({
  message = "Conectando con el servidor de la demo…",
}: ApiRetryPanelProps) {
  const router = useRouter();
  const [attempting, setAttempting] = useState(true);
  const [offline, setOffline] = useState(false);

  const retry = useCallback(async () => {
    setAttempting(true);
    setOffline(false);
    const result = await pingApiHealth({ maxAttempts: 3 });
    if (result.status === "ok") {
      router.refresh();
      return;
    }
    setOffline(true);
    setAttempting(false);
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void retry();
    }, 0);
    return () => clearTimeout(timer);
  }, [retry]);

  return (
    <div className="notice">
      <div className="flex items-start gap-3">
        {attempting && (
          <span
            className="mt-0.5 inline-block h-4 w-4 shrink-0 border-2 border-accent border-t-transparent motion-safe:animate-spin"
            aria-hidden
          />
        )}
        <div className="space-y-2">
          <p className="font-extrabold">
            {offline
              ? "No pudimos cargar los datos de la demo"
              : message}
          </p>
          <p className="text-muted">
            {offline
              ? "El servidor puede estar despertando. Reintenta en unos segundos."
              : "Esto es normal tras unos minutos sin uso."}
          </p>
          {offline && (
            <button
              type="button"
              onClick={() => void retry()}
              className={btnSecondaryClasses}
            >
              Reintentar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
