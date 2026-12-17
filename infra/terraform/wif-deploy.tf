# Despliegue continuo desde GitHub Actions con Workload Identity Federation (sin claves JSON estáticas).
# Solo acepta tokens OIDC emitidos por el repositorio configurado en la rama main.

resource "google_project_service" "iamcredentials" {
  project            = var.project_id
  service            = "iamcredentials.googleapis.com"
  disable_on_destroy = false
}

resource "google_iam_workload_identity_pool" "github_actions" {
  project                   = var.project_id
  workload_identity_pool_id = "github-actions"
  display_name              = "GitHub Actions OIDC"
  description               = "Pool de identidades efímeras para despliegues desde GitHub Actions"

  depends_on = [google_project_service.iamcredentials]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github_actions.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub Actions"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
  }

  attribute_condition = "assertion.repository == '${var.github_owner}/${var.github_repository}' && assertion.ref == 'refs/heads/main'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "github_deploy" {
  project      = var.project_id
  account_id   = var.github_deploy_service_account_id
  display_name = "PropTech GitHub Actions deployer"
}

resource "google_service_account_iam_member" "github_wif_user" {
  service_account_id = google_service_account.github_deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github_actions.name}/attribute.repository/${var.github_owner}/${var.github_repository}"
}

# Mínimo privilegio: subir imágenes al repositorio de Artifact Registry y actualizar solo los dos Cloud Run.
resource "google_artifact_registry_repository_iam_member" "github_deploy_writer" {
  project    = var.project_id
  location   = var.region
  repository = var.artifact_registry_repository
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.github_deploy.email}"

  depends_on = [google_artifact_registry_repository.proptech]
}

resource "google_cloud_run_v2_service_iam_member" "github_deploy_server_developer" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.server.name
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.github_deploy.email}"
}

resource "google_cloud_run_v2_service_iam_member" "github_deploy_mcp_ai_developer" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.mcp_ai.name
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.github_deploy.email}"
}

resource "google_service_account_iam_member" "github_deploy_can_act_as_runtime" {
  for_each = {
    server = google_service_account.server_runtime.name
    mcp_ai = google_service_account.mcp_ai_runtime.name
  }

  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.github_deploy.email}"
}
