import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { context, propagation, trace, TraceFlags } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import type { Request, Response } from "express";
import { createTelemetryProvider, traceRequestMiddleware } from "./telemetry.js";

describe("server telemetry (AlwaysOnSampler)", () => {
  afterEach(() => {
    trace.disable();
    context.disable();
    propagation.disable();
  });

  it("muestrea la petición aunque Cloud Run envíe traceparent con -00 y propaga -01", async () => {
    const exporter = new InMemorySpanExporter();
    const provider = createTelemetryProvider("proj-test", exporter);
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
    trace.setGlobalTracerProvider(provider);

    const parentTraceId = "08872b13461b1bb1cfc0856a3901eac2";
    const parentSpanId = "b2049c91f8be83ca";
    const req = {
      method: "POST",
      path: "/api/v1/documents",
      header: (name: string) =>
        name.toLowerCase() === "traceparent"
          ? `00-${parentTraceId}-${parentSpanId}-00`
          : undefined,
    } as unknown as Request;
    const res = Object.assign(new EventEmitter(), { statusCode: 202 }) as unknown as Response;

    const propagated: Record<string, string> = {};
    traceRequestMiddleware(req, res, () => {
      const active = trace.getActiveSpan()?.spanContext();
      expect(active?.traceId).toBe(parentTraceId);
      expect((active?.traceFlags ?? 0) & TraceFlags.SAMPLED).toBe(TraceFlags.SAMPLED);
      propagation.inject(context.active(), propagated);
      res.emit("finish");
    });

    expect(propagated.traceparent).toMatch(new RegExp(`^00-${parentTraceId}-[0-9a-f]{16}-01$`));
    await provider.forceFlush();
    expect(exporter.getFinishedSpans()).toHaveLength(1);
    await provider.shutdown();
  });
});
