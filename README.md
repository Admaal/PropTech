# PropTech — inteligencia inmobiliaria con IA

[![CI](https://github.com/Admaal/PropTech/actions/workflows/ci.yml/badge.svg)](https://github.com/Admaal/PropTech/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

SaaS multi-tenant para inmobiliarias: cada organización ve su cartera en un mapa, abre la ficha de cada inmueble, sube PDFs y recibe un análisis con IA. Proyecto de portfolio con datos ficticios. [English summary below](#in-english).

**Demo:** https://proptech-web-kappa.vercel.app · [acceso rápido como Demo A o Demo B](https://proptech-web-kappa.vercel.app/login), sin registro

## Qué demuestra

- **Multi-tenancy en la base de datos.** RLS es la frontera entre organizaciones y las reglas de subida viven en las tablas, porque cualquier JWT puede hablar con Supabase sin pasar por la API. Tests de aislamiento entre organizaciones y de permisos negativos ([ADR 003](docs/adr/003-rls-y-service-role-aislado.md), [011](docs/adr/011-invariantes-de-subida-en-la-base-de-datos.md)).
- **IA asíncrona y recuperable.** La API responde 202 y un servicio MCP separado analiza el PDF con Gemini. El transporte va por Pub/Sub con DLQ, los jobs se reclaman con leases y una reconciliación programada recupera los atascados ([001](docs/adr/001-async-ai-via-mcp.md), [005](docs/adr/005-recuperacion-de-jobs-ia-con-leases.md), [008](docs/adr/008-transporte-analisis-pubsub.md), [012](docs/adr/012-reconciliacion-programada.md)).
- **Infraestructura como código con el coste bajo control.** Terraform sobre Cloud Run (`mcp-ai` en `INGRESS_TRAFFIC_INTERNAL_ONLY`), estado remoto en GCS, despliegue desde GitHub Actions con WIF por digest `@sha256`, trazas OTel en Cloud Trace + SLO, tope diario de Gemini con Cloud Quotas y presupuesto con alertas. Objetivo: 0 €/mes ([009](docs/adr/009-estado-remoto-terraform-gcs.md), [010](docs/adr/010-tope-diario-gemini-cloud-quotas.md), [013](docs/adr/013-wif-y-despliegue-por-digest.md), [014](docs/adr/014-otel-cloud-trace-slo-y-red-interna.md)).
- **CI que protege lo importante.** Escaneo de secretos en árbol e historial, escaneo IaC/Docker con Trivy, contratos de RLS, IAM y migraciones, tests de base de datos en un Postgres desechable, builds Docker y E2E con Playwright.

## Capturas

![Recorrido por la demo: login con acceso rápido, dashboard con mapa, ficha de un inmueble y resultado de un análisis de IA](docs/screenshots/demo.gif)

| Dashboard + mapa | Ficha con fotos e IA | Análisis PDF |
|------------------|----------------------|--------------|
| ![Dashboard con mapa y filtros](docs/screenshots/dashboard-mapa.png) | ![Ficha de propiedad](docs/screenshots/propiedad-analisis.png) | ![Resultado del análisis](docs/screenshots/upload-pdf.png) |

## Qué hace

- Login con multi-tenancy por organización y panel de platform admin entre organizaciones.
- Dashboard con filtros y mapa Leaflet que filtra por la zona visible.
- Fichas con fotos, descripción y evaluación de IA.
- Subida de PDF y análisis con Gemini en segundo plano, con historial de análisis.
- Modo demo con límites de ritmo y cuotas: 3 análisis por organización y día, 5 subidas por usuario y hora.

## Stack

| Capa | Tecnología |
|------|------------|
| Frontend | Next.js 16, TypeScript, Tailwind CSS, Leaflet |
| API | Express + Zod + rate limiting |
| Base de datos | Supabase PostgreSQL + RLS + PostGIS |
| IA | MCP + Google Gemini (async) |
| Infra | Docker Compose, Terraform, Cloud Run + Vercel |

Arquitectura y flujo asíncrono del análisis: [docs/architecture.md](docs/architecture.md).

## Decisiones y trade-offs

| Decisión | Por qué | Descartado | ADR |
|----------|---------|------------|-----|
| IA asíncrona vía servicio MCP separado (202 + job) | La API no espera a Gemini ni mezcla IA con transacciones | Llamar Gemini desde Express; cola Redis/BullMQ | [001](docs/adr/001-async-ai-via-mcp.md) |
| Monorepo con componentes separables | Contratos compartidos y despliegue independiente | Repos separados; monolito de proceso único | [002](docs/adr/002-monorepo-componentes-separables.md) |
| RLS como frontera de tenancy; `service_role` solo en mcp-ai | El aislamiento vive en la base de datos, no en un filtro de JavaScript | Filtrar solo en la API; dar `service_role` al API | [003](docs/adr/003-rls-y-service-role-aislado.md) |
| Idempotencia y cuota atómica en la base de datos | Sin carreras de cuota ni duplicados al reintentar | Contar en JS antes de insertar; `POST` sin clave | [004](docs/adr/004-idempotencia-y-cuota-atomica-de-uploads.md) |
| Claim con leases para jobs de IA | Un job caído se recupera sin bloquear el análisis para siempre | Dejar `processing` sin recuperación; llamar a Gemini en cada entrega | [005](docs/adr/005-recuperacion-de-jobs-ia-con-leases.md) |
| Permisos destructivos solo para admins | Borrar documentos y análisis es irreversible | Confiar en la interfaz; delete para todos los miembros | [006](docs/adr/006-permisos-destructivos-para-admins.md) |
| Reglas de subida en las tablas | Cualquier JWT puede hablar con Supabase sin pasar por la API | Confiar en la API y la RPC; escribir con `service_role` | [011](docs/adr/011-invariantes-de-subida-en-la-base-de-datos.md) |
| Reconciliación programada | Con mcp-ai a cero nadie recuperaba análisis atascados | Instancia mínima siempre viva; `pg_cron` en Supabase | [012](docs/adr/012-reconciliacion-programada.md) |
| Capas ligeras en lugar de hexagonal completa | Menos interfaces para un MVP; se añadirán cuando haya un segundo adaptador | Hexagonal pura | [007](docs/adr/007-layered-over-hexagonal.md) |
| Transporte del análisis por Pub/Sub con DLQ | Un fallo de infraestructura se reintenta y, si persiste, llega a una cola visible con alerta | Mantener HTTP con reintentos propios; Cloud Tasks; Redis/BullMQ | [008](docs/adr/008-transporte-analisis-pubsub.md) |
| Estado de Terraform en un bucket de GCS privado y versionado | No depende de una máquina y permite recuperar versiones anteriores | Estado local; estado en el repo; Terraform Cloud | [009](docs/adr/009-estado-remoto-terraform-gcs.md) |
| Tope diario de peticiones a Gemini con Cloud Quotas | Un presupuesto solo avisa; el tope sí corta el gasto | Solo presupuesto; límite en AI Studio | [010](docs/adr/010-tope-diario-gemini-cloud-quotas.md) |
| Despliegue GitHub Actions con WIF y digest `@sha256` | Cero claves estáticas y artefactos inmutables solo tras CI en verde | Clave JSON en GitHub Secrets; trigger paralelo de Cloud Build | [013](docs/adr/013-wif-y-despliegue-por-digest.md) |
| `mcp-ai` interno, `responseJsonSchema` y OTel → Cloud Trace + SLO | Defensa en profundidad, salida estructurada en decodificación y trazas distribuidas a 0 €/mes | `INGRESS_TRAFFIC_ALL`, solo JSON por prompt, sidecar Collector o alertas métricas de pago | [014](docs/adr/014-otel-cloud-trace-slo-y-red-interna.md) |

## Estructura

```
apps/web          → Frontend (mapa, dashboard, análisis)
apps/server       → API REST (Express)
services/mcp-ai   → Análisis IA con Gemini
packages/shared   → Schemas Zod compartidos
supabase/         → Migraciones SQL y seed
infra/terraform/  → Cloud Run (GCP)
docs/             → Guías de despliegue
```

## Probarlo en local

Requisitos: Node.js 22+, pnpm 10 y una cuenta de Supabase. Copia `.env.example` a `.env` y `apps/web/.env.example` a `apps/web/.env.local`.

```bash
pnpm install
pnpm --filter @proptech/shared build
pnpm dev          # web :3000, API :3001, mcp-ai :3002
pnpm test         # suites unitarias de todos los paquetes
pnpm test:db      # RLS, cuota e idempotencia en un Postgres desechable (Docker)
pnpm test:e2e     # Playwright: smoke y subida mockeada
```

Variables, Docker Compose, todos los comandos de test, CI y límites de la demo: [docs/desarrollo.md](docs/desarrollo.md). Despliegue: [GCP](docs/gcp-setup.md), [Cloud Run con Terraform](infra/terraform/README.md) y [Vercel](docs/demo-deploy.md). Seguridad: [SECURITY.md](SECURITY.md).

## Documentación

- [Arquitectura](docs/architecture.md) y [decisiones (ADR)](docs/adr/)
- [Requisitos](docs/requirements.md), [specs](docs/specs/) y [changelog](docs/changelog.md)
- [Datos de demo y privacidad](docs/demo-privacy.md)
- [AGENTS.md](AGENTS.md)

## In English

Multi-tenant real-estate SaaS: each agency sees its portfolio on a map, uploads property PDFs and gets an AI analysis. Built with Next.js, Express, Supabase (Postgres with RLS and PostGIS), an MCP service calling Gemini asynchronously through Pub/Sub with a DLQ, Terraform and Cloud Run. Tenant isolation is enforced by RLS in the database and covered by tests; the cloud bill is kept near zero with quotas and budget alerts. Live demo: https://proptech-web-kappa.vercel.app (one-click demo login, UI in Spanish).

## Autor

Antonio David, desarrollador backend y cloud. [Portfolio](https://admaal.com) · [LinkedIn](https://linkedin.com/in/admaal)

## Licencia

[MIT](LICENSE).
