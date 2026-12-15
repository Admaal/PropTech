import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const mainTf = await readFile(new URL("./main.tf", import.meta.url), "utf8");
const opsTf = await readFile(new URL("./ops.tf", import.meta.url), "utf8");

// APIs de trazas nativas OTLP / Cloud Trace habilitadas en Terraform.
assert.match(
  opsTf,
  /resource\s+"google_project_service"\s+"telemetry"[\s\S]*?service\s*=\s*"telemetry\.googleapis\.com"/,
);
assert.match(
  opsTf,
  /resource\s+"google_project_service"\s+"cloudtrace"[\s\S]*?service\s*=\s*"cloudtrace\.googleapis\.com"/,
);

// Mínimo privilegio: las cuentas runtime solo escriben trazas (sin permisos de administración).
assert.match(
  opsTf,
  /google_project_iam_member"\s+"runtime_traces_writer"[\s\S]*?role\s*=\s*"roles\/telemetry\.tracesWriter"/,
);
assert.match(opsTf, /google_service_account\.server_runtime\.email/);
assert.match(opsTf, /google_service_account\.mcp_ai_runtime\.email/);
assert.doesNotMatch(
  opsTf,
  /roles\/(owner|editor|monitoring\.admin|cloudtrace\.admin)/,
  "las cuentas runtime no deben recibir roles amplios de observabilidad",
);

// Cloud Run recibe OTEL_ENABLED y GCP_PROJECT_ID en ambos servicios.
assert.match(
  mainTf,
  /google_cloud_run_v2_service"\s+"server"[\s\S]*?name\s*=\s*"OTEL_ENABLED"\s*\n\s*value\s*=\s*"true"/,
);
assert.match(
  mainTf,
  /google_cloud_run_v2_service"\s+"mcp_ai"[\s\S]*?name\s*=\s*"OTEL_ENABLED"\s*\n\s*value\s*=\s*"true"/,
);
assert.match(
  mainTf,
  /google_cloud_run_v2_service"\s+"mcp_ai"[\s\S]*?name\s*=\s*"GCP_PROJECT_ID"\s*\n\s*value\s*=\s*var\.project_id/,
);

// SLO de disponibilidad en Cloud Monitoring (sin alerta métrica de burn-rate para mantener 0 €/mes).
assert.match(opsTf, /resource\s+"google_monitoring_custom_service"\s+"proptech_server"/);
assert.match(
  opsTf,
  /resource\s+"google_monitoring_slo"\s+"server_availability"[\s\S]*?goal\s*=\s*0\.99[\s\S]*?rolling_period_days\s*=\s*28/,
);
assert.match(opsTf, /run\.googleapis\.com\/request_count/);

// Guardrail de coste 0 €/mes: solo la alerta métrica existente de DLQ, sin burn-rate alerts nuevas,
// y el presupuesto mensual de 1 € permanece intacto.
const alertPolicies = opsTf.match(/resource\s+"google_monitoring_alert_policy"/g) ?? [];
assert.equal(
  alertPolicies.length,
  1,
  "no añadir nuevas alerting policies métricas (cuestan $1.50/mes por condición); solo debe existir analysis_dlq",
);
assert.match(mainTf, /resource\s+"google_billing_budget"\s+"project"/);

console.log("Observability Terraform contract passed");
