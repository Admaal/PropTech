import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const deployWorkflow = await readFile(
  new URL("../.github/workflows/deploy.yml", import.meta.url),
  "utf8",
);

// Autenticación WIF por OIDC sin claves JSON estáticas.
assert.match(deployWorkflow, /id-token:\s*write/);
assert.match(deployWorkflow, /google-github-actions\/auth@/);
assert.match(deployWorkflow, /workload_identity_provider:/);
assert.match(deployWorkflow, /service_account:/);
assert.doesNotMatch(
  deployWorkflow,
  /credentials_json|BEGIN PRIVATE KEY|SUPABASE|GEMINI_API_KEY|SERVICE_ROLE_KEY/i,
  "el workflow de deploy no debe usar claves JSON estáticas ni exponer secretos",
);

// Solo despliega tras CI verde en main (o ejecución manual).
assert.match(deployWorkflow, /workflow_run:/);
assert.match(deployWorkflow, /timeout-minutes:\s*10/);

// Despliegue inmutable por digest @sha256 (nunca :latest en Cloud Run).
assert.match(deployWorkflow, /apps\/server\/Dockerfile/);
assert.match(deployWorkflow, /services\/mcp-ai\/Dockerfile/);
assert.match(deployWorkflow, /outputs\.digest/);
assert.match(deployWorkflow, /--image=.*@\$\{\{\s*steps\.build-mcp-ai\.outputs\.digest\s*\}\}/);
assert.match(deployWorkflow, /--image=.*@\$\{\{\s*steps\.build-server\.outputs\.digest\s*\}\}/);
assert.doesNotMatch(
  deployWorkflow,
  /--image=[^\n]*:latest/,
  "no desplegar etiquetas mutables :latest en Cloud Run",
);

// No aplica Terraform automáticamente.
assert.doesNotMatch(deployWorkflow, /terraform\s+(plan|apply)/i);

console.log("Deploy workflow WIF + digest contract passed");
