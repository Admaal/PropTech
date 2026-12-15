# Alertas operativas. El email vive en terraform.tfvars, no en el repositorio.

resource "google_monitoring_notification_channel" "alert_email" {
  project      = var.project_id
  display_name = "PropTech alertas (email)"
  type         = "email"

  labels = {
    email_address = var.alert_email
  }
}

# Un mensaje en la DLQ significa que un análisis agotó sus entregas y requiere revisión.
resource "google_monitoring_alert_policy" "analysis_dlq" {
  project      = var.project_id
  display_name = "PropTech: mensaje en analysis-jobs-dlq"
  combiner     = "OR"

  conditions {
    display_name = "Mensajes publicados en la DLQ"

    condition_threshold {
      filter          = "metric.type=\"pubsub.googleapis.com/topic/send_message_operation_count\" AND resource.type=\"pubsub_topic\" AND resource.labels.topic_id=\"analysis-jobs-dlq\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  # Comprobado en producción: el incidente se abre al llegar un mensaje a la DLQ y se cierra solo
  # (~1 min) al terminar la ventana, por lo que un mensaje posterior debería avisar de nuevo. No hace falta
  # alert_strategy. evaluation_missing_data tampoco: exige duración distinta de cero y la API lo
  # rechaza con duration = "0s".
  notification_channels = [google_monitoring_notification_channel.alert_email.id]

  depends_on = [google_pubsub_topic.analysis_jobs_dlq]
}

# Trazas distribuidas vía OTLP nativo (telemetry.googleapis.com -> Cloud Trace, capa gratuita 2,5 M spans/mes).
resource "google_project_service" "telemetry" {
  project            = var.project_id
  service            = "telemetry.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "cloudtrace" {
  project            = var.project_id
  service            = "cloudtrace.googleapis.com"
  disable_on_destroy = false
}

# Mínimo privilegio: las cuentas runtime solo envían spans OTLP a Cloud Trace.
resource "google_project_iam_member" "runtime_traces_writer" {
  for_each = {
    server = google_service_account.server_runtime.email
    mcp_ai = google_service_account.mcp_ai_runtime.email
  }

  project = var.project_id
  role    = "roles/telemetry.tracesWriter"
  member  = "serviceAccount:${each.value}"

  depends_on = [
    google_project_service.telemetry,
    google_project_service.cloudtrace,
  ]
}

# SLO de disponibilidad sobre proptech-server (0 €/mes: sin alerting policy métrica de burn-rate).
resource "google_monitoring_custom_service" "proptech_server" {
  project      = var.project_id
  service_id   = "proptech-server-api"
  display_name = "PropTech API Server (Cloud Run)"
}

resource "google_monitoring_slo" "server_availability" {
  project             = var.project_id
  service             = google_monitoring_custom_service.proptech_server.service_id
  slo_id              = "proptech-server-availability-99"
  display_name        = "99% disponibilidad HTTP (sin 5xx) en 28 días"
  goal                = 0.99
  rolling_period_days = 28

  request_based_sli {
    good_total_ratio {
      good_service_filter  = "metric.type=\"run.googleapis.com/request_count\" AND resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"${var.server_service_name}\" AND metric.label.response_code_class!=\"5xx\""
      total_service_filter = "metric.type=\"run.googleapis.com/request_count\" AND resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"${var.server_service_name}\""
    }
  }
}
