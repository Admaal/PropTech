# ADR-013: Despliegue desde GitHub Actions con WIF e imágenes por digest

## Contexto

El despliegue continuo se ejecutaba desde un trigger de Cloud Build (`proptech-deploy-main` + `cloudbuild.yaml`)
que publicaba imágenes etiquetadas por commit (`:<sha>`) y no verificaba previamente que el workflow de CI en
GitHub Actions hubiese terminado en verde ni analizaba configuraciones IaC/Docker con escáner de seguridad.

## Decisión

- Provisionar en Terraform ([wif-deploy.tf](../../infra/terraform/wif-deploy.tf)) un Workload Identity Pool
  y un proveedor OIDC para GitHub (`https://token.actions.githubusercontent.com`) restringido por
  `attribute_condition` exclusivamente al repositorio `Admaal/PropTech` y la rama `refs/heads/main`.
- Vincular el pool a una cuenta de servicio dedicada (`proptech-github-deploy`) con mínimo privilegio:
  `roles/artifactregistry.writer` en el repositorio `proptech`, `roles/run.developer` solo en los dos
  servicios Cloud Run y `roles/iam.serviceAccountUser` sobre las cuentas runtime.
- Desplegar desde [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) únicamente tras
  completarse en verde el workflow `CI` en `main` (o bajo `workflow_dispatch`), resolviendo y aplicando
  el digest inmutable `@sha256:...` en Cloud Run.
- Retirar el trigger duplicado de Cloud Build y `cloudbuild.yaml` para evitar carreras de doble despliegue.
- Añadir un job `security-scan` en CI con Trivy (`scan-type: config`) sobre Terraform y Dockerfiles.

## Alternativas consideradas

- **Mantener Cloud Build en paralelo:** provocaría dos despliegues simultáneos en cada push a `main`.
- **Clave JSON de Service Account en GitHub Secrets:** introduce una credencial estática con riesgo de
  filtración y rotación manual.
- **Desplegar por tag `:latest` o `:<sha>`:** los tags son mutables en el registro; el digest `@sha256`
  garantiza reproducibilidad bit a bit entre build y revisión de Cloud Run.

## Consecuencias

- Cero claves estáticas de GCP en GitHub; autenticación efímera OIDC a coste 0 €/mes.
- Ningún despliegue en producción sale antes de que CI (tests, contratos, RLS, Trivy y builds) esté en verde.
- Tras aplicar Terraform, hay que definir las tres variables de repositorio no secretas en GitHub:
  `GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_DEPLOY_SERVICE_ACCOUNT`.
