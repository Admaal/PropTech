import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const wifTf = await readFile(new URL("./wif-deploy.tf", import.meta.url), "utf8");
const mainTf = await readFile(new URL("./main.tf", import.meta.url), "utf8");
const outputsTf = await readFile(new URL("./outputs.tf", import.meta.url), "utf8");
const variablesTf = await readFile(new URL("./variables.tf", import.meta.url), "utf8");

// Workload Identity Federation para GitHub Actions (sin claves JSON estáticas).
assert.match(wifTf, /resource\s+"google_iam_workload_identity_pool"\s+"github_actions"/);
assert.match(
  wifTf,
  /resource\s+"google_iam_workload_identity_pool_provider"\s+"github"[\s\S]*?issuer_uri\s*=\s*"https:\/\/token\.actions\.githubusercontent\.com"/,
);

// Restricción estricta de repositorio y rama main en attribute_condition.
assert.match(
  wifTf,
  /attribute_condition\s*=\s*"assertion\.repository == '\$\{var\.github_owner\}\/\$\{var\.github_repository\}' && assertion\.ref == 'refs\/heads\/main'"/,
);
assert.match(
  wifTf,
  /google_service_account_iam_member"\s+"github_wif_user"[\s\S]*?role\s*=\s*"roles\/iam\.workloadIdentityUser"/,
);

// Mínimo privilegio en la SA de despliegue: solo AR writer, run.developer por servicio e iam.serviceAccountUser sobre runtimes.
assert.match(wifTf, /resource\s+"google_service_account"\s+"github_deploy"/);
assert.match(
  wifTf,
  /google_artifact_registry_repository_iam_member"\s+"github_deploy_writer"[\s\S]*?roles\/artifactregistry\.writer/,
);
assert.match(
  wifTf,
  /google_cloud_run_v2_service_iam_member"\s+"github_deploy_server_developer"[\s\S]*?roles\/run\.developer/,
);
assert.match(
  wifTf,
  /google_cloud_run_v2_service_iam_member"\s+"github_deploy_mcp_ai_developer"[\s\S]*?roles\/run\.developer/,
);
assert.match(
  wifTf,
  /google_service_account_iam_member"\s+"github_deploy_can_act_as_runtime"[\s\S]*?roles\/iam\.serviceAccountUser/,
);

// Test negativo de permisos (riesgo «rol nuevo»): nada de roles amplios ni acceso a secretos.
assert.doesNotMatch(
  wifTf,
  /roles\/(owner|editor|run\.admin|secretmanager\.secretAccessor|iam\.serviceAccountKeyAdmin)/,
  "la SA de despliegue WIF no debe recibir permisos amplios ni acceso a secretos",
);
assert.doesNotMatch(
  wifTf,
  /allUsers|allAuthenticatedUsers/,
  "el pool WIF no debe abrirse a identidades públicas",
);

// Sin trigger duplicado de Cloud Build en main (evita carreras de doble despliegue).
assert.doesNotMatch(
  mainTf,
  /resource\s+"google_cloudbuild_trigger"\s+"deploy_main"/,
  "el despliegue en main pasa a GitHub Actions WIF para evitar despliegues duplicados",
);

// Presupuesto FinOps y lifecycle de imágenes siguen vigentes.
assert.match(mainTf, /ignore_changes\s*=\s*\[[\s\S]*template\[0\]\.containers\[0\]\.image/);
assert.match(mainTf, /resource\s+"google_billing_budget"\s+"project"/);
assert.match(mainTf, /threshold_percent\s*=\s*0\.5/);
assert.match(mainTf, /threshold_percent\s*=\s*1\.0/);

// Outputs y variables requeridos para configurar GitHub Actions sin secretos estáticos.
assert.match(outputsTf, /output\s+"workload_identity_provider"/);
assert.match(outputsTf, /output\s+"github_deploy_service_account"/);
assert.match(variablesTf, /variable\s+"github_owner"/);
assert.match(variablesTf, /variable\s+"github_repository"/);

console.log("WIF Deploy Terraform contract passed");
