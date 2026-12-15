import { beforeEach, describe, expect, it, vi } from "vitest";

const { claim, markFailed, download, updateMaybeSingle, generateContent } = vi.hoisted(() => ({
  claim: vi.fn(),
  markFailed: vi.fn(),
  download: vi.fn(),
  updateMaybeSingle: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

vi.mock("./lib/supabase.js", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        download,
      }),
    },
    from: () => ({
      update: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: updateMaybeSingle,
              }),
            }),
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("./job-recovery.js", () => ({
  claimAnalysisJob: claim,
  markAnalysisFailed: markFailed,
  startLeaseHeartbeat: () => () => {},
}));

import { runAnalysis } from "./analyze.js";
import { GEMINI_ANALYSIS_RESPONSE_SCHEMA } from "./gemini-schema.js";

const job = {
  analysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  documentId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  storagePath: "11111111-1111-4111-8111-111111111111/prop/doc.pdf",
  organizationId: "11111111-1111-4111-8111-111111111111",
};

const claimed = { ...job, attemptCount: 1 };
const gemini = { apiKey: "test-key", models: ["gemini-test"] };

describe("runAnalysis — resultado para el transporte (AC-04..AC-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    download.mockResolvedValue({ data: null, error: { message: "sin datos" } });
  });

  it("envía responseJsonSchema y responseMimeType application/json a Gemini", async () => {
    claim.mockResolvedValue(claimed);
    download.mockResolvedValue({
      data: { arrayBuffer: async () => new TextEncoder().encode("%PDF-1.4").buffer },
      error: null,
    });
    generateContent.mockResolvedValue({
      text: JSON.stringify({
        solvency_score: 88,
        risk_level: "low",
        extracted_data: { monthly_income: 3100, anomalies: [] },
        report_markdown: "Solvencia sólida.",
      }),
      usageMetadata: {
        promptTokenCount: 120,
        candidatesTokenCount: 45,
        totalTokenCount: 165,
      },
    });
    updateMaybeSingle.mockResolvedValue({ data: { id: job.analysisId }, error: null });

    expect(await runAnalysis(job, "req-schema", gemini)).toBe("completed");
    expect(generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-test",
        config: expect.objectContaining({
          responseMimeType: "application/json",
          responseJsonSchema: GEMINI_ANALYSIS_RESPONSE_SCHEMA,
        }),
      }),
    );
  });

  it("si el job no se puede reclamar (ya resuelto o con lease vigente) devuelve skipped (AC-05)", async () => {
    claim.mockResolvedValue(null);
    expect(await runAnalysis(job, "req-1", gemini)).toBe("skipped");
    expect(markFailed).not.toHaveBeenCalled();
  });

  it("si Supabase no responde al reclamar devuelve transient (AC-06)", async () => {
    claim.mockRejectedValue(new Error("supabase caído"));
    expect(await runAnalysis(job, "req-1", gemini)).toBe("transient");
  });

  it("si el análisis falla por negocio lo marca como failed y devuelve failed (AC-07)", async () => {
    claim.mockResolvedValue(claimed);
    markFailed.mockResolvedValue(undefined);
    expect(await runAnalysis(job, "req-1", gemini)).toBe("failed");
    expect(markFailed).toHaveBeenCalled();
  });

  it("si además no se puede marcar como failed (infraestructura) devuelve transient (AC-06)", async () => {
    claim.mockResolvedValue(claimed);
    markFailed.mockRejectedValue(new Error("supabase caído"));
    expect(await runAnalysis(job, "req-1", gemini)).toBe("transient");
  });
});
