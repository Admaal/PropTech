import { TraceFlags, trace } from "@opentelemetry/api";

// Logger JSON mínimo para Cloud Run. Solo escribe campos de una lista cerrada:
// nunca nombres de fichero, contenido de PDF ni claves.
export interface LogFields {
  service?: string;
  requestId?: string;
  analysisId?: string;
  model?: string;
  attempt?: number;
  status?: number;
  /** Código de PostgREST o SQLSTATE: identifica el fallo sin texto libre. */
  errorCode?: string;
}

type LogLevel = "info" | "warn" | "error";

const SEVERITY: Record<LogLevel, string> = {
  info: "INFO",
  warn: "WARNING",
  error: "ERROR",
};

const ALLOWED_FIELDS = [
  "service",
  "requestId",
  "analysisId",
  "model",
  "attempt",
  "status",
  "errorCode",
] as const;

export function logEvent(
  level: LogLevel,
  msg: string,
  fields: LogFields = {},
): void {
  const line: Record<string, unknown> = {
    severity: SEVERITY[level],
    level,
    msg,
    time: new Date().toISOString(),
  };
  for (const key of ALLOWED_FIELDS) {
    if (fields[key] !== undefined) line[key] = fields[key];
  }
  const spanContext = trace.getActiveSpan()?.spanContext();
  const projectId = process.env.GCP_PROJECT_ID;
  if (spanContext && projectId && spanContext.traceId && spanContext.spanId) {
    line["logging.googleapis.com/trace"] = `projects/${projectId}/traces/${spanContext.traceId}`;
    line["logging.googleapis.com/spanId"] = spanContext.spanId;
    line["logging.googleapis.com/trace_sampled"] =
      (spanContext.traceFlags & TraceFlags.SAMPLED) === TraceFlags.SAMPLED;
  }
  console.log(JSON.stringify(line));
}
