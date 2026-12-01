# ADR-005: Recuperación de jobs IA con claim y leases

## Contexto

El API responde rápido y dispara el análisis IA de forma asíncrona. Un proceso
puede caer después de aceptar el job, o dos entregas pueden intentar procesar el
mismo análisis. Una cola gestionada no forma parte del alcance de este portfolio.

## Decisión

- mcp-ai reclama el análisis mediante una actualización condicional atómica:
  `pending`, un `failed` reintentable o un `processing` cuyo lease expiró.
- El claim incrementa `attempt_count` y devuelve el documento y la organización
  autoritativos desde PostgreSQL; no se confía en la ruta enviada por el cliente.
- El worker renueva el lease durante la llamada a Gemini y permite como máximo
  tres intentos con backoff acotado.
- Un reconciliador periódico vuelve a intentar jobs pendientes, fallidos
  reintentables o abandonados. Filtra en la consulta, antes del límite de 20, con las
  mismas condiciones que el claim: lo que no se puede reclamar no ocupa sitio.
- Antes de buscar candidatos, el reconciliador pasa a `failed`, con mensaje y sin
  reintento, los `processing` que agotaron los tres intentos y tienen el lease vencido.
- Cada llamada a Gemini tiene un límite de 120 s. Al vencer, el intento falla sin
  probar otro modelo y queda reintentable. Sin límite, el heartbeat mantendría vivo el
  lease de una llamada colgada.
- Solo se persiste una respuesta que pasa los schemas Zod existentes.

## Alternativas consideradas

- **Dejar el estado en `processing` sin recuperación:** rechazada porque una caída
  dejaría análisis bloqueados para siempre.
- **Permitir que cada entrega llame directamente a Gemini:** rechazada porque
  duplica llamadas y coste.
- **Introducir Pub/Sub, Redis o una cola externa:** descartada hasta que el volumen
  justifique la infraestructura. *Actualización:* el transporte del análisis pasó a
  Pub/Sub con DLQ (ver [ADR-008](008-transporte-analisis-pubsub.md)). Los claims y
  leases de este ADR siguen vigentes: gestionan los fallos de negocio y las entregas
  duplicadas.

## Consecuencias

- La tabla de análisis contiene estado operativo adicional y necesita una
  migración reversible.
- Un lease expirado representa una recuperación de un worker probablemente caído;
  el heartbeat reduce el riesgo de reclamar un proceso vivo.
- Los tests unitarios cubren claim exclusivo, backoff, marcado recuperable, selección
  de candidatos, cierre de agotados y límite de Gemini; el contrato de migración
  verifica también la función de renovación del lease.
- El filtro del reconciliador y el tope de tres intentos repiten en mcp-ai las
  condiciones de `claim_analysis_job`: si cambian en SQL, hay que cambiarlas también.
- El cierre de agotados compara el lease con el reloj de mcp-ai. Con un lease de 300 s
  renovado cada 30 s, un desfase de segundos no cierra un worker vivo.
- El reconciliador solo corría mientras había una instancia de mcp-ai
  (`min_instance_count = 0`). Desde [ADR-012](012-reconciliacion-programada.md) lo lanza
  Cloud Scheduler cada 15 min.
