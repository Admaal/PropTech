# ADR-014: Red interna en mcp-ai, constrained decoding y OTel → Cloud Trace + SLO

## Contexto

Tras migrar el análisis a Pub/Sub ([ADR-008](008-transporte-analisis-pubsub.md)) y la reconciliación a
Cloud Scheduler ([ADR-012](012-reconciliacion-programada.md)), `proptech-mcp-ai` ya solo concede
`roles/run.invoker` a las cuentas `analysis-push` y `reconcile-scheduler`, pero seguía expuesto en red
como `INGRESS_TRAFFIC_ALL`. Además, Gemini recibía el esquema JSON solo en el prompt, y la observabilidad
se limitaba a logs sin trazas distribuidas ni objetivo medible de disponibilidad (SLO).

## Decisión

- **Red interna:** cambiar `proptech-mcp-ai` a `INGRESS_TRAFFIC_INTERNAL_ONLY` en Terraform. Pub/Sub push y
  Cloud Scheduler del mismo proyecto acceden como tráfico interno con OIDC a coste 0 €, sin VPC Connector.
- **Constrained decoding:** pasar `responseJsonSchema` (alineado con `AnalysisResultSchema`) junto a
  `responseMimeType: "application/json"` en `@google/genai`, conservando Zod como validación defensiva.
- **OpenTelemetry nativo hacia Cloud Trace:** exportar spans vía OTLP/HTTP JSON directo a
  `https://telemetry.googleapis.com/v1/traces` con `roles/telemetry.tracesWriter` (reemplazando el antiguo
  `cloud-trace-exporter` deprecado), propagando `traceparent` por atributos de Pub/Sub, añadiendo atributos
  semánticos `gen_ai.*` (modelo y tokens sin prompts ni PII) y correlacionando logs estructurados mediante
  `logging.googleapis.com/trace` y `logging.googleapis.com/spanId`.
- **SLO en Cloud Monitoring:** declarar `google_monitoring_custom_service` y `google_monitoring_slo`
  (99 % de disponibilidad HTTP sin 5xx en ventana móvil de 28 días) **sin** añadir nuevas políticas métricas
  de alerta de *burn-rate* (que facturan \$1,50/mes por condición), manteniendo el coste en 0 €/mes.

## Alternativas consideradas

- **Sidecar de OpenTelemetry Collector en Cloud Run:** desacopla la exportación pero añade memoria/CPU
  adicional en cada instancia. El exportador OTLP/HTTP directo con token de metadatos mantiene un solo
  contenedor de 512 MiB y `cpu_idle = true`.
- **VPC + Load Balancer + Cloud Armor:** aporta WAF y red privada completa pero añade un coste fijo
  mensual incompatible con el presupuesto de 0 €/mes.
- **Alerta de *burn-rate* sobre el SLO:** útil en producción con tráfico real, pero desde 2025 cada
  condición métrica en Cloud Monitoring tiene coste fijo mensual.

## Consecuencias

- Defensa en profundidad real en `mcp-ai`: frontera de red interna + IAM `run.invoker` + verificación OIDC.
- Trazabilidad distribuida completa HTTP → Pub/Sub → `mcp-ai` → Gemini en Cloud Trace y Cloud Logging dentro
  de la capa gratuita (2,5 M spans/mes y 50 GiB/mes de logs).
- Menor tasa de errores de formato en Gemini gracias al *constrained decoding* nativo.
