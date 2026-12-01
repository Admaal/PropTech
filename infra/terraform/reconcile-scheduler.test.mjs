import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schedulerTf = await readFile(new URL("./reconcile-scheduler.tf", import.meta.url), "utf8");
const mainTf = await readFile(new URL("./main.tf", import.meta.url), "utf8");

assert.match(
  schedulerTf,
  /resource\s+"google_project_service"\s+"cloudscheduler"[\s\S]*?service\s*=\s*"cloudscheduler\.googleapis\.com"/,
  "la API de Cloud Scheduler debe habilitarse en Terraform",
);

assert.match(schedulerTf, /resource\s+"google_cloud_scheduler_job"\s+"reconcile"/);
assert.match(schedulerTf, /schedule\s*=\s*"\*\/15 \* \* \* \*"/, "el reconciliador corre cada 15 min");
assert.match(schedulerTf, /http_method\s*=\s*"POST"/);
assert.match(schedulerTf, /uri\s*=\s*"\$\{var\.mcp_ai_url\}\/internal\/reconcile"/);
assert.match(
  schedulerTf,
  /oidc_token\s*\{[\s\S]*?service_account_email\s*=\s*google_service_account\.reconcile_scheduler\.email[\s\S]*?audience\s*=\s*"\$\{var\.mcp_ai_url\}\/internal\/reconcile"/,
  "el job firma con su propia cuenta y la audiencia del endpoint",
);

// La cuenta del job solo puede invocar mcp-ai, no el proyecto.
assert.match(
  schedulerTf,
  /resource\s+"google_cloud_run_v2_service_iam_member"\s+"reconcile_invoker"[\s\S]*?name\s*=\s*google_cloud_run_v2_service\.mcp_ai\.name[\s\S]*?role\s*=\s*"roles\/run\.invoker"[\s\S]*?member\s*=\s*"serviceAccount:\$\{google_service_account\.reconcile_scheduler\.email\}"/,
);
assert.doesNotMatch(schedulerTf, /google_project_iam_member/);

assert.match(
  mainTf,
  /name\s*=\s*"RECONCILE_AUDIENCE"\s*\n\s*value\s*=\s*"\$\{var\.mcp_ai_url\}\/internal\/reconcile"/,
  "mcp-ai debe validar la misma audiencia que usa el job",
);
assert.match(
  mainTf,
  /name\s*=\s*"RECONCILE_SERVICE_ACCOUNT"\s*\n\s*value\s*=\s*google_service_account\.reconcile_scheduler\.email/,
);

// Todo el trabajo de mcp-ai ocurre dentro de una petición: se paga solo mientras dura.
const mcpAiService = /resource\s+"google_cloud_run_v2_service"\s+"mcp_ai"[\s\S]*?\r?\n}\r?\n/.exec(mainTf)?.[0] ?? "";
assert.match(mcpAiService, /cpu_idle\s*=\s*true/, "mcp-ai debe facturarse por petición");
