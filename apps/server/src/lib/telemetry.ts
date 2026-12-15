import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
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
import type { NextFunction, Request, Response } from "express";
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

function createOtlpGcpSpanExporter(projectId: string): SpanExporter {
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
          const token = await fetchMetadataAccessToken();
          const res = await fetch(TELEMETRY_TRACES_URL, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
              "x-goog-user-project": projectId,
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

export function createTelemetryProvider(
  projectId: string,
  exporter: SpanExporter,
): TracerProvider {
  return new TracerProvider({
    sampler: new AlwaysOnSampler(),
    resource: resourceFromAttributes({
      "service.name": "proptech-server",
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

  const exporter = createOtlpGcpSpanExporter(env.GCP_PROJECT_ID);
  const provider = createTelemetryProvider(env.GCP_PROJECT_ID, exporter);

  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);
  activeProvider = provider;
  return provider;
}

/**
 * Envuelve cada petición HTTP en un span OTel propagando W3C traceparent entrante.
 * No registra cabeceras de autorización, cookies ni cuerpos para evitar PII.
 */
export function traceRequestMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const carrier: Record<string, string> = {};
  const traceparent = req.header("traceparent");
  if (traceparent) carrier.traceparent = traceparent;
  const tracestate = req.header("tracestate");
  if (tracestate) carrier.tracestate = tracestate;

  const parentCtx = propagation.extract(context.active(), carrier);
  const tracer = trace.getTracer("proptech-server");

  context.with(parentCtx, () => {
    tracer.startActiveSpan(
      `${req.method} ${req.path}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          "http.request.method": req.method,
          "url.path": req.path,
        },
      },
      (span) => {
        res.once("finish", () => {
          span.setAttribute("http.response.status_code", res.statusCode);
          if (res.statusCode >= 500) {
            span.setStatus({ code: SpanStatusCode.ERROR });
          }
          span.end();
          if (req.method !== "OPTIONS") {
            void activeProvider?.forceFlush().catch(() => {});
          }
        });
        next();
      },
    );
  });
}
