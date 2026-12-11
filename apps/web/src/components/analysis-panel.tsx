"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentAnalysis, RiskLevel } from "@proptech/shared";
import { fetchAnalysis } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { RiskTag } from "@/components/risk-tag";
import { alertErrorClasses } from "@/lib/ui-styles";

const riskBarColors: Record<RiskLevel, string> = {
  low: "bg-success",
  medium: "bg-warning",
  high: "bg-error",
};

interface AnalysisPanelProps {
  analysisId: string;
  seed?: DocumentAnalysis | null;
  onUpdate?: (analysis: DocumentAnalysis) => void;
}

export function AnalysisPanel({
  analysisId,
  seed = null,
  onUpdate,
}: AnalysisPanelProps) {
  const [analysis, setAnalysis] = useState<DocumentAnalysis | null>(seed);
  const [error, setError] = useState<string | null>(null);
  const [showEngineWarmup, setShowEngineWarmup] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const pendingSinceRef = useRef<number | null>(null);

  const poll = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      const data = await fetchAnalysis(session.access_token, analysisId);
      setAnalysis(data);
      setError(null);
      onUpdate?.(data);
      return data.status;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error al cargar análisis";
      setError(msg);
      if (msg.includes("Demasiadas peticiones")) {
        return "pending" as const;
      }
      return "failed" as const;
    }
  }, [analysisId, onUpdate]);

  useEffect(() => {
    const terminal =
      analysis?.status === "completed" || analysis?.status === "failed";
    if (terminal) return;

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let intervalMs = 2000;

    const tick = async () => {
      const status = await poll();
      if (!active) return;
      if (status === "pending" || status === "processing") {
        // Backoff hasta 10s si el análisis tarda (evita rate limit en colas largas)
        intervalMs = Math.min(intervalMs * 1.2, 10000);
        timer = setTimeout(tick, intervalMs);
      }
    };

    void tick();

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [poll, analysis?.status]);

  const isPending =
    !analysis ||
    analysis.status === "pending" ||
    analysis.status === "processing";

  useEffect(() => {
    if (!isPending) {
      pendingSinceRef.current = null;
      const timer = setTimeout(() => {
        setShowEngineWarmup(false);
        setElapsedSec(0);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (pendingSinceRef.current == null) {
      pendingSinceRef.current = Date.now();
    }

    const elapsed = Date.now() - pendingSinceRef.current;
    const delay = Math.max(0, 3_000 - elapsed);
    const warmupTimer = setTimeout(() => setShowEngineWarmup(true), delay);

    const tickElapsed = () => {
      if (pendingSinceRef.current == null) return;
      setElapsedSec(
        Math.floor((Date.now() - pendingSinceRef.current) / 1000),
      );
    };
    tickElapsed();
    const elapsedTimer = setInterval(tickElapsed, 1000);

    return () => {
      clearTimeout(warmupTimer);
      clearInterval(elapsedTimer);
    };
  }, [isPending, analysis?.status]);

  if (error) {
    return (
      <div className={alertErrorClasses} role="alert">
        {error}
      </div>
    );
  }

  if (!analysis || analysis.status === "pending" || analysis.status === "processing") {
    return (
      <div>
        <p className="font-extrabold">
          {analysis?.status === "processing"
            ? "Analizando documento con IA…"
            : "En cola de análisis…"}
        </p>
        <div className="mt-3 h-3 w-full border border-edge" aria-hidden="true">
          <div className="h-full w-1/3 bg-accent motion-safe:animate-pulse" />
        </div>
        {showEngineWarmup && (
          <div className="mt-3 text-sm text-muted">
            <p>
              Preparando el motor de análisis… La primera vez puede tardar entre
              1 y 3 minutos (arranque en frío + IA).
            </p>
            {elapsedSec > 0 && <p>Tiempo transcurrido: {elapsedSec} s</p>}
          </div>
        )}
      </div>
    );
  }

  if (analysis.status === "failed") {
    return (
      <div className={alertErrorClasses}>
        <p className="font-extrabold">El análisis ha fallado</p>
        <p className="mt-1">{analysis.error_message ?? "Error desconocido"}</p>
      </div>
    );
  }

  const score = analysis.solvency_score ?? 0;
  const risk = analysis.risk_level ?? "medium";

  return (
    <div className="space-y-8">
      <div>
        <h4 className="font-extrabold">Resultado del análisis</h4>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <p>
            <span className="block text-sm text-muted">Solvencia</span>
            <span className="text-display-s leading-none font-extrabold tracking-display">
              {score}
            </span>
            <span className="text-lg text-muted">/100</span>
          </p>
          <span className="text-lg font-extrabold">
            <RiskTag risk={risk} withPrefix />
          </span>
        </div>
        <div className="mt-4 h-4 w-full border-2 border-edge" aria-hidden="true">
          <div
            className={`h-full ${riskBarColors[risk]}`}
            style={{ width: `${score}%` }}
          />
        </div>
      </div>

      {analysis.extracted_data && (
        <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
          {analysis.extracted_data.monthly_income != null && (
            <div>
              <dt className="text-muted">Ingresos mensuales</dt>
              <dd className="text-lg font-extrabold">
                {analysis.extracted_data.monthly_income.toLocaleString("es-ES")}
                &nbsp;€
              </dd>
            </div>
          )}
          {analysis.extracted_data.employer && (
            <div>
              <dt className="text-muted">Empleador</dt>
              <dd className="font-medium">{analysis.extracted_data.employer}</dd>
            </div>
          )}
          {analysis.extracted_data.contract_type && (
            <div>
              <dt className="text-muted">Tipo de contrato</dt>
              <dd className="font-medium">
                {analysis.extracted_data.contract_type}
              </dd>
            </div>
          )}
        </dl>
      )}

      {analysis.extracted_data?.anomalies &&
        analysis.extracted_data.anomalies.length > 0 && (
          <div>
            <p className="font-extrabold">Anomalías detectadas</p>
            <ul className="mt-2 max-w-[65ch] list-disc space-y-1 pl-5 text-sm">
              {analysis.extracted_data.anomalies.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}

      {analysis.report_markdown && (
        <div>
          <p className="font-extrabold">Informe</p>
          <div className="mt-2 max-w-[65ch] text-sm leading-relaxed whitespace-pre-wrap">
            {analysis.report_markdown}
          </div>
        </div>
      )}

      {analysis.duration_ms != null && (
        <p className="text-xs text-muted">
          Procesado en {(analysis.duration_ms / 1000).toFixed(1)} s
          {analysis.tokens_used != null && `, ${analysis.tokens_used} tokens`}
        </p>
      )}
    </div>
  );
}
