# Arquitectura — PropTech

## Visión general

Plataforma SaaS multi-tenant para agencias e inversores inmobiliarios. Cada organización ve únicamente sus datos gracias a Row-Level Security en PostgreSQL.

```mermaid
flowchart TB
  subgraph client [Cliente]
    Web[apps/web]
  end

  subgraph supabase [Supabase]
    Auth[Auth JWT]
    PG[(PostgreSQL + RLS)]
    Storage[(Storage)]
  end

  subgraph gcp [GCP Cloud Run y Pub/Sub]
    Server[apps/server]
    Topic[[Pub/Sub analysis-jobs]]
    DLQ[[analysis-jobs-dlq]]
    MCP[services/mcp-ai]
  end

  Web -->|REST + JWT| Server
  Web --> Auth
  Server --> PG
  Server --> Storage
  Server -->|publica AnalyzeJob| Topic
  Topic -->|push OIDC, 5 entregas| MCP
  Topic -.->|tras 5 fallos de infraestructura| DLQ
  MCP --> Gemini[Gemini API]
  MCP -->|service_role + claim/lease| PG
  Web -->|polling| Server
```

## Capas del backend (apps/server)

Arquitectura en capas ligera — no hexagonal completa:

| Capa | Responsabilidad |
|------|-----------------|
| `routes/` | HTTP delgado, parseo, respuestas |
| `services/` | Orquestación de lógica de negocio |
| `repositories/` | Acceso a Supabase |
| `middleware/` | Auth JWT, manejo de errores |

## Multi-tenancy

- Tenant = `organizations`
- Usuarios vinculados vía `organization_members`
- RLS: `organization_id IN (SELECT private.user_organization_ids())`
- La API usa el JWT del usuario → Supabase aplica RLS automáticamente
- `member` conserva lectura e inserción del flujo de upload; crear inmuebles o candidatos
  y las operaciones destructivas requieren `private.user_is_org_admin(...)`.
- La ruta del PDF y la cuota diaria se imponen en las tablas, así que valen también para
  quien escribe en Supabase sin pasar por la API.

## Flujo IA (implementado)

1. Usuario sube PDF con `Idempotency-Key` → server guarda temporalmente en Storage
2. RPC atómica valida propiedad, cuota e idempotencia y crea metadata + análisis
   `status=pending` → responde **202**; la cuota normal de tres análisis diarios
   se impone en PostgreSQL (trigger con contador propio: borrar no la devuelve) y no acepta un
   límite superior enviado por el cliente
3. Server publica el `AnalyzeJob` en Pub/Sub propagando `requestId` y `traceparent`
4. mcp-ai (`INGRESS_TRAFFIC_INTERNAL_ONLY`) recibe el push OIDC de Pub/Sub, reclama el análisis con un lease; jobs abandonados se recuperan y no se
   procesan concurrentemente. Un reconciliador reintenta solo lo reclamable y cierra como
   `failed` lo que agotó sus tres intentos. En Cloud Run lo lanza Cloud Scheduler cada 15 min
   por `POST /internal/reconcile` (OIDC), aunque mcp-ai esté a cero; en local, un temporizador
   cada 60 s ([ADR-012](adr/012-reconciliacion-programada.md))
5. mcp-ai descarga PDF, llama Gemini con `responseJsonSchema` (*constrained decoding*, máximo 120 s por llamada) registrando spans OTel `gen_ai.*`, valida Zod y actualiza
   Supabase
6. Frontend hace polling a `GET /analyses/:id` cada 2s

## Mapa (Leaflet)

- Dashboard con mapa OpenStreetMap y marcadores por nivel de riesgo
- Filtro opcional por bounding box (`bbox=minLng,minLat,maxLng,maxLat`)
- PostGIS en BD para índice geográfico; filtro vía lat/lng en API

## Despliegue

- **Local:** `pnpm dev` o `docker compose up`
- **GCP:** Terraform en `infra/terraform/` (Cloud Run server + mcp-ai)
- **CI:** GitHub Actions — build, typecheck, tests RLS, contratos de infraestructura
  y auditoría de dependencias

## Decisiones documentadas

Decisiones arquitectónicas formales (contexto, decisión, alternativas y consecuencias):

- [ADR-001](adr/001-async-ai-via-mcp.md): IA asíncrona vía servicio MCP separado
- [ADR-002](adr/002-monorepo-componentes-separables.md): Monorepo con componentes separables
- [ADR-003](adr/003-rls-y-service-role-aislado.md): RLS como frontera de tenancy y service role aislado
- [ADR-004](adr/004-idempotencia-y-cuota-atomica-de-uploads.md): Idempotencia y cuota atómica de uploads
- [ADR-005](adr/005-recuperacion-de-jobs-ia-con-leases.md): Recuperación de jobs IA con claim y leases
- [ADR-006](adr/006-permisos-destructivos-para-admins.md): Operaciones destructivas reservadas a admins
- [ADR-007](adr/007-layered-over-hexagonal.md): Capas ligeras en lugar de hexagonal completa
- [ADR-008](adr/008-transporte-analisis-pubsub.md): Transporte de análisis por Pub/Sub con DLQ
- [ADR-009](adr/009-estado-remoto-terraform-gcs.md): Estado de Terraform en un bucket remoto de GCS
- [ADR-010](adr/010-tope-diario-gemini-cloud-quotas.md): Tope diario de peticiones a Gemini con Cloud Quotas
- [ADR-011](adr/011-invariantes-de-subida-en-la-base-de-datos.md): Reglas de subida impuestas en la base de datos
- [ADR-012](adr/012-reconciliacion-programada.md): Reconciliación lanzada por Cloud Scheduler
- [ADR-013](adr/013-wif-y-despliegue-por-digest.md): Despliegue desde GitHub Actions con WIF e imágenes por digest
- [ADR-014](adr/014-otel-cloud-trace-slo-y-red-interna.md): Red interna en mcp-ai, constrained decoding y OTel → Cloud Trace + SLO

Resumen con trade-offs en el [README](../README.md#decisiones-y-trade-offs).

## Límites conocidos

Decisiones de alcance tomadas a propósito, para que no se confundan con olvidos:

- **SLO sin alerta de *burn-rate*.** El trazado distribuido OTel (`telemetry.googleapis.com` → Cloud Trace),
  la correlación de logs y el SLO de disponibilidad (99 % en 28 días) están en capa gratuita; se omiten
  nuevas *alerting policies* métricas para no salir de 0 €/mes ([ADR-014](adr/014-otel-cloud-trace-slo-y-red-interna.md)).
- **Sin badge de cobertura.** La cobertura no se mide en el CI; un badge sin medición sería
  engañoso. El README solo muestra el estado del CI.
- **Logs de texto fuera del análisis.** El `requestId` se correlaciona entre el server y mcp-ai
  en el flujo de análisis. El resto de los logs del server siguen siendo texto.
- **Tope de Gemini por modelo.** Con el fallback entre tres modelos, el máximo teórico es de
  150 × 3 peticiones al día ([ADR-010](adr/010-tope-diario-gemini-cloud-quotas.md)).
- **El CI no aplica Terraform.** El CI valida la infraestructura; el `apply` se hace a mano.
- **El e2e del CI usa subidas simuladas.** No sube PDFs reales: no gasta cuota ni llama a Gemini.
- **Caídas reales de Supabase sin provocar.** Los reintentos y la DLQ se verificaron inyectando un fallo de entrega; la correspondencia `transient` → `5xx` la cubre un test unitario.
