import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type Context,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  ExportResultCode,
  W3CTraceContextPropagator,
  type ExportResult,
} from "@opentelemetry/core";
import { JsonTraceSerializer } from "@opentelemetry/otlp-transformer";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  AlwaysOnSampler,
  BatchSpanProcessor,
  TracerProvider,
  type ReadableSpan,
  type SpanExporter,
} from "@opentelemetry/sdk-trace";
import { z } from "zod";

const TELEMETRY_TRACES_URL = "https://telemetry.googleapis.com/v1/traces";
const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

const MetadataTokenSchema = z.object({ access_token: z.string().min(1) });

async function fetchMetadataAccessToken(): Promise<string> {
  const res = await fetch(METADATA_TOKEN_URL, {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!res.ok) {
    throw new Error(`Token de metadatos GCP no disponible (HTTP ${res.status})`);
  }
  return MetadataTokenSchema.parse(await res.json()).access_token;
}

export interface OtlpGcpExporterOptions {
  projectId: string;
  getAccessToken?: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

/**
 * Exportador OTLP/HTTP JSON hacia Google Cloud Telemetry API (telemetry.googleapis.com).
 * Obtiene un token fresco en cada envío para evitar expiración en instancias calientes.
 */
export function createOtlpGcpSpanExporter(
  options: OtlpGcpExporterOptions,
): SpanExporter {
  const getToken = options.getAccessToken ?? fetchMetadataAccessToken;
  const doFetch = options.fetchImpl ?? fetch;

  return {
    export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
      if (spans.length === 0) {
        resultCallback({ code: ExportResultCode.SUCCESS });
        return;
      }

      void (async () => {
        try {
          const payload = JsonTraceSerializer.serializeRequest(spans);
          if (!payload) {
            resultCallback({ code: ExportResultCode.SUCCESS });
            return;
          }
          const token = await getToken();
          const res = await doFetch(TELEMETRY_TRACES_URL, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
              "x-goog-user-project": options.projectId,
            },
            body: Buffer.from(payload).toString("utf8"),
          });
          if (!res.ok) {
            resultCallback({
              code: ExportResultCode.FAILED,
              error: new Error(`OTLP export rejected (HTTP ${res.status})`),
            });
            return;
          }
          resultCallback({ code: ExportResultCode.SUCCESS });
        } catch (err) {
          resultCallback({
            code: ExportResultCode.FAILED,
            error: err instanceof Error ? err : new Error(String(err)),
          });
        }
      })();
    },
    async shutdown(): Promise<void> {
      // Sin conexiones persistentes que cerrar.
    },
  };
}

let activeProvider: TracerProvider | null = null;

/**
 * Crea el TracerProvider con AlwaysOnSampler: con tráfico bajo de portfolio
 * garantiza que el 100 % de análisis y llamadas Gemini lleguen a Cloud Trace
 * aunque el balanceador de Cloud Run marque traceparent con -00.
 */
export function createTelemetryProvider(
  projectId: string,
  exporter: SpanExporter,
): TracerProvider {
  return new TracerProvider({
    sampler: new AlwaysOnSampler(),
    resource: resourceFromAttributes({
      "service.name": "proptech-mcp-ai",
      "gcp.project_id": projectId,
    }),
    spanProcessors: [new BatchSpanProcessor({ exporter })],
  });
}

export function initTelemetry(
  env: NodeJS.ProcessEnv = process.env,
): TracerProvider | null {
  if (activeProvider) return activeProvider;
  if (env.OTEL_ENABLED !== "true" || !env.GCP_PROJECT_ID) {
    return null;
  }

  const exporter = createOtlpGcpSpanExporter({
    projectId: env.GCP_PROJECT_ID,
  });
  const provider = createTelemetryProvider(env.GCP_PROJECT_ID, exporter);

  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);
  activeProvider = provider;
  return provider;
}

export async function forceFlushTelemetry(): Promise<void> {
  if (!activeProvider) return;
  await activeProvider.forceFlush();
}

export function extractTraceContext(
  carrier?: Record<string, string>,
): Context {
  if (!carrier) return context.active();
  return propagation.extract(context.active(), carrier);
}

export interface GeminiUsageLike {
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export async function withGeminiSpan<T extends GeminiUsageLike>(
  meta: { model: string; analysisId: string },
  fn: () => Promise<T>,
): Promise<T> {
  const tracer = trace.getTracer("proptech-mcp-ai");
  return tracer.startActiveSpan(
    "gen_ai.generate_content",
    {
      kind: SpanKind.CLIENT,
      attributes: {
        "gen_ai.system": "gcp.gemini",
        "gen_ai.operation.name": "generate_content",
        "gen_ai.request.model": meta.model,
        "proptech.analysis_id": meta.analysisId,
      },
    },
    async (span) => {
      try {
        const result = await fn();
        const inputTokens = result.usageMetadata?.promptTokenCount;
        const outputTokens = result.usageMetadata?.candidatesTokenCount;
        if (typeof inputTokens === "number") {
          span.setAttribute("gen_ai.usage.input_tokens", inputTokens);
        }
        if (typeof outputTokens === "number") {
          span.setAttribute("gen_ai.usage.output_tokens", outputTokens);
        }
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: err instanceof Error ? err.name : "GeminiError",
        });
        throw err;
      } finally {
        span.end();
      }
    },
  );
}
