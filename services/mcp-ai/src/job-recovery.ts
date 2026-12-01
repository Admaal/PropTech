import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const ClaimedAnalysisJobRowSchema = z.object({
  analysis_id: z.guid(),
  document_id: z.guid(),
  organization_id: z.guid(),
  storage_path: z.string().min(1),
  attempt_count: z.number().int().positive(),
});

// El mismo tope que aplica claim_analysis_job en la base de datos.
export const MAX_ATTEMPTS = 3;

export interface ClaimedAnalysisJob {
  analysisId: string;
  documentId: string;
  organizationId: string;
  storagePath: string;
  attemptCount: number;
}

export async function claimAnalysisJob(
  supabase: SupabaseClient,
  analysisId: string,
): Promise<ClaimedAnalysisJob | null> {
  const { data, error } = await supabase.rpc("claim_analysis_job", {
    p_analysis_id: analysisId,
    p_lease_seconds: 300,
  });

  if (error) {
    throw new Error(`No se pudo reclamar el análisis: ${error.message}`);
  }

  const raw = Array.isArray(data) ? data[0] : data;
  if (!raw) return null;

  const row = ClaimedAnalysisJobRowSchema.parse(raw);
  return {
    analysisId: row.analysis_id,
    documentId: row.document_id,
    organizationId: row.organization_id,
    storagePath: row.storage_path,
    attemptCount: row.attempt_count,
  };
}

export function calculateRetryDelaySeconds(attemptCount: number): number {
  const normalizedAttempt = Math.max(1, Math.floor(attemptCount));
  return Math.min(900, 30 * 2 ** (normalizedAttempt - 1));
}

export function startLeaseHeartbeat(
  supabase: SupabaseClient,
  analysisId: string,
): () => void {
  const timer = setInterval(() => {
    void renewLease(supabase, analysisId);
  }, 30_000);

  return () => clearInterval(timer);
}

async function renewLease(
  supabase: SupabaseClient,
  analysisId: string,
): Promise<void> {
  try {
    await supabase.rpc("renew_analysis_job", {
      p_analysis_id: analysisId,
      p_lease_seconds: 300,
    });
  } catch {
    // La siguiente reconciliación decidirá si el lease sigue siendo válido.
  }
}

// Un worker que muere en su último intento deja la fila en processing y nadie
// puede volver a reclamarla: se cierra aquí cuando vence el lease.
export async function failExhaustedJobs(supabase: SupabaseClient): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("document_analyses")
    .update({
      status: "failed",
      error_message: `El análisis se interrumpió y agotó sus ${MAX_ATTEMPTS} intentos`,
      completed_at: now,
      lease_until: null,
      next_retry_at: null,
    })
    .eq("status", "processing")
    .gte("attempt_count", MAX_ATTEMPTS)
    .or(`lease_until.is.null,lease_until.lt.${now}`);

  if (error) {
    throw Object.assign(
      new Error(`No se pudieron cerrar los análisis agotados: ${error.message}`),
      { code: error.code },
    );
  }
}

export async function markAnalysisFailed(
  supabase: SupabaseClient,
  analysisId: string,
  message: string,
  attemptCount: number,
  durationMs?: number,
): Promise<void> {
  const nextRetryAt =
    attemptCount < MAX_ATTEMPTS
      ? new Date(
          Date.now() + calculateRetryDelaySeconds(attemptCount) * 1000,
        ).toISOString()
      : null;

  const { error } = await supabase
    .from("document_analyses")
    .update({
      status: "failed",
      error_message: message,
      duration_ms: durationMs ?? null,
      completed_at: new Date().toISOString(),
      lease_until: null,
      next_retry_at: nextRetryAt,
    })
    .eq("id", analysisId)
    .eq("status", "processing")
    .eq("attempt_count", attemptCount);

  if (error) {
    throw new Error(`No se pudo marcar el análisis como fallido: ${error.message}`);
  }
}
