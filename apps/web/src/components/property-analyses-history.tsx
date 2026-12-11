"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentAnalysis, DocumentAnalysisWithFilename } from "@proptech/shared";
import { fetchAnalyses } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { AnalysisPanel } from "@/components/analysis-panel";
import { Icon } from "@/components/icons";
import { RiskTag } from "@/components/risk-tag";

const statusLabels: Record<string, string> = {
  pending: "En cola",
  processing: "Procesando",
  completed: "Completado",
  failed: "Fallido",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface PropertyAnalysesHistoryProps {
  propertyId: string;
  initialAnalyses?: DocumentAnalysisWithFilename[];
  refreshKey?: number;
  activeAnalysisId?: string | null;
  onActiveAnalysisComplete?: () => void;
  onActiveAnalysisFailed?: () => void;
}

export function PropertyAnalysesHistory({
  propertyId,
  initialAnalyses = [],
  refreshKey = 0,
  activeAnalysisId = null,
  onActiveAnalysisComplete,
  onActiveAnalysisFailed,
}: PropertyAnalysesHistoryProps) {
  const [analyses, setAnalyses] =
    useState<DocumentAnalysisWithFilename[]>(initialAnalyses);
  const [manualExpandedId, setManualExpandedId] = useState<string | null>(
    initialAnalyses[0]?.id ?? null,
  );
  const [loading, setLoading] = useState(false);
  const notifiedRef = useRef<string | null>(null);

  const expandedId = activeAnalysisId ?? manualExpandedId;

  useEffect(() => {
    notifiedRef.current = null;
  }, [activeAnalysisId]);

  const syncAnalysis = useCallback((updated: DocumentAnalysis) => {
    setAnalyses((prev) =>
      prev.map((item) =>
        item.id === updated.id ? { ...item, ...updated } : item,
      ),
    );
  }, []);

  useEffect(() => {
    if (refreshKey === 0 && initialAnalyses.length > 0) return;

    let cancelled = false;

    void (async () => {
      setLoading(true);
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session || cancelled) return;
        const data = await fetchAnalyses(session.access_token, propertyId);
        if (!cancelled) setAnalyses(data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [propertyId, refreshKey, initialAnalyses.length]);

  useEffect(() => {
    if (!activeAnalysisId) return;
    const active = analyses.find((a) => a.id === activeAnalysisId);
    if (!active) return;

    if (active.status === "completed") {
      const key = `${activeAnalysisId}:completed`;
      if (notifiedRef.current === key) return;
      notifiedRef.current = key;
      onActiveAnalysisComplete?.();
    }

    if (active.status === "failed") {
      const key = `${activeAnalysisId}:failed`;
      if (notifiedRef.current === key) return;
      notifiedRef.current = key;
      onActiveAnalysisFailed?.();
    }
  }, [analyses, activeAnalysisId, onActiveAnalysisComplete, onActiveAnalysisFailed]);

  return (
    <section>
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-edge pb-2">
        <h3 className="text-md tracking-normal">Historial de análisis</h3>
        {loading && <span className="text-sm text-muted">Actualizando…</span>}
      </div>

      {analyses.length === 0 && !activeAnalysisId ? (
        <p className="py-4 text-sm text-muted">
          Aún no hay análisis para este inmueble. Sube un PDF arriba para
          empezar.
        </p>
      ) : (
        <ul className="divide-y divide-rule">
          {activeAnalysisId &&
            !analyses.some((a) => a.id === activeAnalysisId) && (
              <li className="py-4">
                <p className="mb-4 text-sm font-extrabold">
                  Análisis en curso…
                </p>
                <AnalysisPanel
                  key={activeAnalysisId}
                  analysisId={activeAnalysisId}
                  onUpdate={syncAnalysis}
                />
              </li>
            )}
          {analyses.map((a) => {
            const expanded = expandedId === a.id;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setManualExpandedId(expanded ? null : a.id)}
                  className="flex w-full flex-wrap items-center gap-x-6 gap-y-1 py-4 text-left text-sm hover:bg-paper-2 active:bg-rule sm:flex-nowrap"
                >
                  <span className="min-w-0 flex-1 basis-full sm:basis-0">
                    <span className="block font-extrabold [overflow-wrap:anywhere]">
                      {a.filename ?? "Documento PDF"}
                    </span>
                    <span className="flex flex-wrap gap-x-4 text-muted">
                      <time dateTime={a.created_at}>
                        {formatDate(a.created_at)}
                      </time>
                      <span>{statusLabels[a.status]}</span>
                    </span>
                  </span>
                  {a.risk_level && <RiskTag risk={a.risk_level} />}
                  {a.solvency_score != null && (
                    <span className="font-extrabold">
                      {a.solvency_score}/100
                    </span>
                  )}
                  <Icon
                    name="down"
                    className={`ml-auto sm:ml-0 ${expanded ? "rotate-180" : ""}`}
                  />
                </button>
                {expanded && (
                  <div className="pt-2 pb-8">
                    <AnalysisPanel
                      key={a.id}
                      analysisId={a.id}
                      seed={a}
                      onUpdate={syncAnalysis}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
