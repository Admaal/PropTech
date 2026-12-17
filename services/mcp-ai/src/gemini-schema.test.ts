import { describe, expect, it } from "vitest";
import { AnalysisResultSchema } from "@proptech/shared";
import { GEMINI_ANALYSIS_RESPONSE_SCHEMA } from "./gemini-schema.js";

describe("GEMINI_ANALYSIS_RESPONSE_SCHEMA", () => {
  it("declara un JSON Schema válido y restringido para constrained decoding de Gemini", () => {
    expect(GEMINI_ANALYSIS_RESPONSE_SCHEMA.type).toBe("object");
    expect(GEMINI_ANALYSIS_RESPONSE_SCHEMA.additionalProperties).toBe(false);
    expect(GEMINI_ANALYSIS_RESPONSE_SCHEMA.required).toEqual([
      "solvency_score",
      "risk_level",
      "extracted_data",
      "report_markdown",
    ]);

    const props = GEMINI_ANALYSIS_RESPONSE_SCHEMA.properties;
    expect(props.solvency_score).toMatchObject({
      type: "number",
      minimum: 0,
      maximum: 100,
    });
    expect(props.risk_level).toMatchObject({
      type: "string",
      enum: ["low", "medium", "high"],
    });
    expect(props.report_markdown).toMatchObject({ type: "string" });

    expect(props.extracted_data).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["anomalies"],
    });
    expect(props.extracted_data.properties.anomalies).toMatchObject({
      type: "array",
      items: { type: "string" },
    });
  });

  it("cubre exactamente las claves de AnalysisResultSchema y un payload conforme pasa Zod", () => {
    const zodRootKeys = Object.keys(AnalysisResultSchema.shape).sort();
    const schemaRootKeys = Object.keys(GEMINI_ANALYSIS_RESPONSE_SCHEMA.properties).sort();
    expect(schemaRootKeys).toEqual(zodRootKeys);

    const sample = {
      solvency_score: 78,
      risk_level: "medium",
      extracted_data: {
        monthly_income: 2400,
        employer: "Acme SL",
        contract_type: "indefinido",
        anomalies: ["Ingresos justos respecto al alquiler"],
      },
      report_markdown: "Análisis resumido de solvencia.",
    };
    expect(() => AnalysisResultSchema.parse(sample)).not.toThrow();
  });
});
