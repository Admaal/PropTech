output "server_url" {
  value       = google_cloud_run_v2_service.server.uri
  description = "URL pública del API server"
}

output "mcp_ai_url" {
  value       = google_cloud_run_v2_service.mcp_ai.uri
  description = "URL interna de mcp-ai (INGRESS_TRAFFIC_INTERNAL_ONLY + IAM run.invoker por OIDC)"
}

output "workload_identity_provider" {
  value       = google_iam_workload_identity_pool_provider.github.name
  description = "Recurso del proveedor WIF para configurar GCP_WORKLOAD_IDENTITY_PROVIDER en GitHub"
}

output "github_deploy_service_account" {
  value       = google_service_account.github_deploy.email
  description = "Cuenta de servicio para configurar GCP_DEPLOY_SERVICE_ACCOUNT en GitHub"
}
