// JSON Schema soportado por Gemini (constrained decoding vía responseJsonSchema).
// Debe permanecer alineado con AnalysisResultSchema en @proptech/shared;
// parseGeminiAnalysisJson (Zod) sigue validando la salida como segunda capa defensiva.
export const GEMINI_ANALYSIS_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "solvency_score",
    "risk_level",
    "extracted_data",
    "report_markdown",
  ],
  properties: {
    solvency_score: {
      type: "number",
      minimum: 0,
      maximum: 100,
      description: "Puntuación de solvencia de 0 a 100",
    },
    risk_level: {
      type: "string",
      enum: ["low", "medium", "high"],
      description: "Nivel de riesgo financiero",
    },
    extracted_data: {
      type: "object",
      additionalProperties: false,
      required: ["anomalies"],
      properties: {
        monthly_income: {
          type: "number",
          description: "Ingresos mensuales en euros si constan en el documento",
        },
        employer: {
          type: "string",
          description: "Empleador si consta en el documento",
        },
        contract_type: {
          type: "string",
          description: "Tipo de contrato laboral si consta en el documento",
        },
        anomalies: {
          type: "array",
          items: { type: "string" },
          description: "Anomalías o inconsistencias detectadas en el documento",
        },
      },
    },
    report_markdown: {
      type: "string",
      description:
        "Informe breve en español (2-4 párrafos) justificando el nivel de riesgo",
    },
  },
} as const;
