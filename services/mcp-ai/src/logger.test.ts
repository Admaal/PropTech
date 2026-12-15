import { afterEach, describe, expect, it, vi } from "vitest";
import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { logEvent } from "./logger.js";

describe("logEvent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emite una línea JSON con nivel, mensaje y requestId", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    logEvent("info", "análisis iniciado", {
      service: "mcp-ai",
      requestId: "req-123",
      analysisId: "an-1",
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line).toMatchObject({
      level: "info",
      msg: "análisis iniciado",
      service: "mcp-ai",
      requestId: "req-123",
      analysisId: "an-1",
    });
    expect(typeof line.time).toBe("string");
  });

  it("no escribe campos fuera de la lista permitida, como rutas de fichero", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    logEvent("warn", "reintento", {
      service: "mcp-ai",
      requestId: "req-123",
      storagePath: "org-1/prop-1/doc-1.pdf",
    } as Parameters<typeof logEvent>[2]);

    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line).not.toHaveProperty("storagePath");
  });

  it("correlaciona logs JSON con Cloud Trace cuando hay un span OTel activo", async () => {
    const prevProject = process.env.GCP_PROJECT_ID;
    process.env.GCP_PROJECT_ID = "proj-trace";

    const exporter = new InMemorySpanExporter();
    const provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter })],
    });
    const cm = new AsyncLocalStorageContextManager().enable();
    context.setGlobalContextManager(cm);
    trace.setGlobalTracerProvider(provider);

    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const tracer = trace.getTracer("logger-test");
      tracer.startActiveSpan("job.run", (span) => {
        const sc = span.spanContext();
        logEvent("info", "con traza", { service: "mcp-ai", requestId: "req-t" });
        span.end();

        const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
        expect(line["logging.googleapis.com/trace"]).toBe(
          `projects/proj-trace/traces/${sc.traceId}`,
        );
        expect(line["logging.googleapis.com/spanId"]).toBe(sc.spanId);
        expect(line["logging.googleapis.com/trace_sampled"]).toBe(true);
      });
    } finally {
      await provider.shutdown();
      trace.disable();
      context.disable();
      if (prevProject === undefined) delete process.env.GCP_PROJECT_ID;
      else process.env.GCP_PROJECT_ID = prevProject;
    }
  });
});
