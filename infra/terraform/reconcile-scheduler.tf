# Reconciliación programada (ADR-012): Cloud Scheduler despierta mcp-ai cada 15 min, aunque
# esté a cero, para recuperar análisis atascados. La llamada lleva un OIDC de su propia cuenta.

resource "google_project_service" "cloudscheduler" {
  project            = var.project_id
  service            = "cloudscheduler.googleapis.com"
  disable_on_destroy = false
}

resource "google_service_account" "reconcile_scheduler" {
  project      = var.project_id
  account_id   = "reconcile-scheduler"
  display_name = "PropTech: reconciliación programada de mcp-ai"
}

# La cuenta del job solo puede invocar mcp-ai.
resource "google_cloud_run_v2_service_iam_member" "reconcile_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.mcp_ai.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.reconcile_scheduler.email}"
}

resource "google_cloud_scheduler_job" "reconcile" {
  project          = var.project_id
  region           = var.region
  name             = "mcp-ai-reconcile"
  description      = "Recupera análisis atascados aunque mcp-ai esté a cero"
  schedule         = "*/15 * * * *"
  time_zone        = "Etc/UTC"
  attempt_deadline = "600s"

  http_target {
    http_method = "POST"
    uri         = "${var.mcp_ai_url}/internal/reconcile"

    oidc_token {
      service_account_email = google_service_account.reconcile_scheduler.email
      audience              = "${var.mcp_ai_url}/internal/reconcile"
    }
  }

  depends_on = [
    google_project_service.cloudscheduler,
    google_cloud_run_v2_service_iam_member.reconcile_invoker,
  ]
}
