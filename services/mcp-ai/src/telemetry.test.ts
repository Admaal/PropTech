import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { context, propagation, trace, TraceFlags } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { ExportResultCode, W3CTraceContextPropagator } from "@opentelemetry/core";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import {
  createOtlpGcpSpanExporter,
  createTelemetryProvider,
  extractTraceContext,
  forceFlushTelemetry,
  withGeminiSpan,
} from "./telemetry.js";

describe("telemetry (OTel → Cloud Trace + gen_ai.*)", () => {
  let exporter: InMemorySpanExporter;
  let provider: TracerProvider;
  let contextManager: AsyncLocalStorageContextManager;

  beforeEach(() => {
    exporter = new InMemorySpanExporter();
    provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter })],
    });
    contextManager = new AsyncLocalStorageContextManager().enable();
    context.setGlobalContextManager(contextManager);
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
    trace.setGlobalTracerProvider(provider);
  });

  afterEach(async () => {
    await provider.shutdown();
    trace.disable();
    context.disable();
    propagation.disable();
    vi.restoreAllMocks();
  });

  it("extrae traceparent de los atributos de Pub/Sub y mantiene el mismo traceId", () => {
    const parentTraceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const parentSpanId = "00f067aa0ba902b7";
    const extracted = extractTraceContext({
      traceparent: `00-${parentTraceId}-${parentSpanId}-01`,
    });

    const tracer = trace.getTracer("test");
    context.with(extracted, () => {
      const span = tracer.startSpan("pubsub.process");
      span.end();
    });

    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(1);
    expect(spans[0]?.spanContext().traceId).toBe(parentTraceId);
    expect(spans[0]?.parentSpanContext?.spanId).toBe(parentSpanId);
  });

  it("registra atributos semánticos gen_ai.* de uso sin volcar prompts, respuestas ni PII", async () => {
    const result = await withGeminiSpan(
      { model: "gemini-2.5-flash-lite", analysisId: "an-123" },
      async () => ({
        text: JSON.stringify({
          extracted_data: { employer: "Empresa Secreta SL", monthly_income: 4200 },
          report_markdown: "Informe confidencial de nómina",
        }),
        usageMetadata: {
          promptTokenCount: 250,
          candidatesTokenCount: 95,
          totalTokenCount: 345,
        },
      }),
    );

    expect(result.usageMetadata?.totalTokenCount).toBe(345);
    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(1);

    const attrs = spans[0]?.attributes ?? {};
    expect(attrs["gen_ai.system"]).toBe("gcp.gemini");
    expect(attrs["gen_ai.operation.name"]).toBe("generate_content");
    expect(attrs["gen_ai.request.model"]).toBe("gemini-2.5-flash-lite");
    expect(attrs["gen_ai.usage.input_tokens"]).toBe(250);
    expect(attrs["gen_ai.usage.output_tokens"]).toBe(95);

    const serialized = JSON.stringify(attrs);
    expect(serialized).not.toContain("Empresa Secreta");
    expect(serialized).not.toContain("Informe confidencial");
    expect(serialized).not.toContain("4200");
  });

  it("exporta spans en OTLP/HTTP JSON a telemetry.googleapis.com con token Bearer y x-goog-user-project", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const otlpExporter = createOtlpGcpSpanExporter({
      projectId: "gen-lang-client-0665399020",
      getAccessToken: async () => "gcp-token-123",
      fetchImpl: fetchMock,
    });

    const tracer = trace.getTracer("test");
    const span = tracer.startSpan("test.export");
    span.end();

    const finished = exporter.getFinishedSpans();
    const exportCode = await new Promise<ExportResultCode>((resolve) => {
      otlpExporter.export(finished, (res) => resolve(res.code));
    });

    expect(exportCode).toBe(ExportResultCode.SUCCESS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://telemetry.googleapis.com/v1/traces");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer gcp-token-123");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["x-goog-user-project"]).toBe("gen-lang-client-0665399020");
  });

  it("muestrea siempre (AlwaysOnSampler) aunque traceparent entrante venga con flag -00", async () => {
    const customExporter = new InMemorySpanExporter();
    const customProvider = createTelemetryProvider("proj-test", customExporter);
    const parentTraceId = "08872b13461b1bb1cfc0856a3901eac2";
    const parentSpanId = "b2049c91f8be83ca";
    const extracted = extractTraceContext({
      traceparent: `00-${parentTraceId}-${parentSpanId}-00`,
    });

    const tracer = customProvider.getTracer("test");
    context.with(extracted, () => {
      const span = tracer.startSpan("pubsub.analyze");
      expect(span.spanContext().traceId).toBe(parentTraceId);
      expect(span.spanContext().traceFlags & TraceFlags.SAMPLED).toBe(
        TraceFlags.SAMPLED,
      );
      span.end();
    });

    await customProvider.forceFlush();
    expect(customExporter.getFinishedSpans()).toHaveLength(1);
    await customProvider.shutdown();
  });

  it("forceFlushTelemetry resuelve limpio sin provider activo", async () => {
    await expect(forceFlushTelemetry()).resolves.toBeUndefined();
  });
});
