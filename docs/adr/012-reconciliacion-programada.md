# ADR-012: La reconciliación de análisis la lanza Cloud Scheduler

## Contexto

El reconciliador de [ADR-005](005-recuperacion-de-jobs-ia-con-leases.md) era un temporizador
dentro de mcp-ai. Con `min_instance_count = 0` solo corría mientras alguna petición mantenía viva
una instancia: un análisis abandonado o en espera de reintento podía quedarse así hasta la
siguiente subida.

Despertar mcp-ai con un cron no bastaba: tenía `cpu_idle = false` para que el envío HTTP pudiera
seguir analizando después del 202, así que cada instancia despierta se facturaba entera hasta
apagarse (hasta 15 min por llamada). En producción el análisis ya llega por Pub/Sub
([ADR-008](008-transporte-analisis-pubsub.md)), cuyo push espera al análisis dentro de la petición.

## Decisión

- Cloud Scheduler llama cada 15 min a `POST /internal/reconcile` de mcp-ai con un OIDC de la
  cuenta `reconcile-scheduler`, que solo tiene `run.invoker` sobre mcp-ai. mcp-ai comprueba
  audiencia y cuenta con el mismo verificador que el push de Pub/Sub; si faltan, rechaza todo.
- El reconciliador espera a los análisis que lanza, así que todo el trabajo ocurre dentro de la
  petición, y mcp-ai pasa a `cpu_idle = true` (facturación por petición).
- En Cloud Run se quita el temporizador: fuera de una petición la CPU está limitada y un trabajo
  reclamado se quedaría a medias con el lease tomado. En local se mantiene cada 60 s.

## Alternativas consideradas

- **`min_instance_count = 1`:** el reconciliador siempre vivo, pero una instancia facturada
  todo el mes.
- **Cron en Supabase (`pg_cron` + `pg_net`):** guarda en la base de datos una credencial para
  llamar a mcp-ai y reparte la lógica entre dos sitios.
- **Workflow programado de GitHub Actions:** necesita la `service_role` en GitHub y su
  programación no es puntual.

## Consecuencias

- Un análisis atascado se recupera en 15 min como máximo, sin tráfico.
- 96 llamadas al día; Cloud Scheduler incluye 3 jobs gratis por cuenta de facturación.
- El envío HTTP (`ANALYSIS_TRANSPORT=http`) ya no es válido en Cloud Run: el análisis en
  segundo plano tras el 202 se quedaría sin CPU. Un test de contrato fija `pubsub`.
- El cambio necesita `terraform apply`; hasta entonces el endpoint responde 401 y mcp-ai sigue
  con el temporizador.
