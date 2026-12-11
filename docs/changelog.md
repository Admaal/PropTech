# Changelog

Cambios desde que el repositorio es público. Cada entrada enlaza a su pull request.
El historial anterior es privado y no se reconstruye aquí.

## 2026-12-11

### Cambios
- **Rediseño de la web:** nuevo sistema visual (Chivo Mono, bordes rectos y un solo acento), precio
  en cada marcador del mapa, listado denso y solvencia como cifra principal de la ficha. Guía en
  [design-system.md](design-system.md). [#93](https://github.com/Admaal/PropTech/pull/93)

### Seguridad
- **Dependencias:** `minimatch` 11.0.10 (aviso leve, solo herramientas de lint)
  [#95](https://github.com/Admaal/PropTech/pull/95) y `cross-spawn` 7.1.1 (inyección de comandos
  en Windows) [#93](https://github.com/Admaal/PropTech/pull/93)

### Documentación
- **GIF de la demo** con el diseño nuevo. [#97](https://github.com/Admaal/PropTech/pull/97)

## 2026-12-02

### Mantenimiento
- **`.claude/` fuera del repositorio:** la configuración local de agentes deja de versionarse.
  [#87](https://github.com/Admaal/PropTech/pull/87)

## 2026-12-01

### Mantenimiento
- **Deuda menor:** la migración `00014_keep_alive` pasa a `00018` (había dos `00014`) y un test
  impide números repetidos; los errores internos del server se registran en JSON con mensaje
  (sin secretos), código y pila; los fallos del reconciliador llevan su código; y se borra código
  sin uso. [#85](https://github.com/Admaal/PropTech/pull/85)

### Correcciones
- **Reconciliación programada:** con mcp-ai a cero, un análisis atascado esperaba a la siguiente
  subida. Ahora Cloud Scheduler lanza el reconciliador cada 15 min, y mcp-ai pasa a facturarse
  por petición. [ADR-012](adr/012-reconciliacion-programada.md). [#83](https://github.com/Admaal/PropTech/pull/83)
- **Tope de subidas a Storage** (migración `00019`): un `member` podía subir PDFs directamente
  al bucket sin límite. Ahora son como mucho 5 nuevos por organización y día, salvo platform
  admins. [ADR-011](adr/011-invariantes-de-subida-en-la-base-de-datos.md). [#82](https://github.com/Admaal/PropTech/pull/82)
- **Recuperación de análisis en mcp-ai:** 20 análisis fallidos sin reintento dejaban al
  reconciliador sin ver los pendientes nuevos; un análisis interrumpido en su tercer intento se
  quedaba en `processing` para siempre y ahora acaba en `failed`; y la llamada a Gemini tiene un
  límite de 120 s, tras el cual se reintenta.
  [ADR-005](adr/005-recuperacion-de-jobs-ia-con-leases.md). [#80](https://github.com/Admaal/PropTech/pull/80)

### Dependencias
- **`minimatch` 11.0.8:** dos avisos publicados tras el cambio anterior afectaban a la 11.0.1
  fijada (solo herramientas de lint). [#86](https://github.com/Admaal/PropTech/pull/86)
- **Alertas de Dependabot a cero:** los overrides fijaban versiones ya vulnerables de `hono`,
  `@hono/node-server`, `fast-uri`, `ip-address`, `qs` y `brace-expansion`; se suben a las
  corregidas y se añaden `minimatch` y `baseline-browser-mapping`. `vitest` pasa a 4.1.12.
  [#84](https://github.com/Admaal/PropTech/pull/84)
- **`cross-spawn` 7.1.0**, forzado con un override: la auditoría del CI fallaba por
  [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) (inyección de comandos
  en Windows). [#79](https://github.com/Admaal/PropTech/pull/79)

## 2026-11-30

### Correcciones
- **Reglas de subida en la base de datos** (migración `00017`): con un login se podía saltar la
  cuota de análisis y apuntar `storage_path` a ficheros ajenos hablando con Supabase directamente.
  Además, crear inmuebles y candidatos pasa a requerir admin, las cuentas demo son `member` y quien
  sube un PDF puede retirarlo si no se llegó a registrar.
  [ADR-011](adr/011-invariantes-de-subida-en-la-base-de-datos.md). [#78](https://github.com/Admaal/PropTech/pull/78)

### Infraestructura y operación
- **Tests contra un Postgres desechable** (`pnpm test:db` y job `database` en el CI). [#78](https://github.com/Admaal/PropTech/pull/78)

## 2026-11-15

### Correcciones
- **Seed idempotente:** cada ejecución duplicaba las propiedades de la demo (24 inmuebles en vez
  de 12). Ahora se puede repetir sin duplicar datos. [#69](https://github.com/Admaal/PropTech/pull/69)

### Dependencias
- **`@types/multer` 2.3.0 y `eslint-config-next` 16.4.6**, aplicados juntos sobre el `main`
  actual. [#70](https://github.com/Admaal/PropTech/pull/70)

### Documentación
- **GIF de la demo** en el README. [#68](https://github.com/Admaal/PropTech/pull/68)
- **Coste y límites reales en el README**, specs versionadas con cuatro archivadas, nota en el
  ADR 005 y este changelog. [#67](https://github.com/Admaal/PropTech/pull/67)

### Infraestructura y operación
- **Limpieza de imágenes en Artifact Registry:** el repositorio pasa a estar en Terraform y conserva
  las 5 últimas versiones de cada imagen; borra lo que tenga más de 7 días y no esté entre ellas, para
  que el almacenamiento no crezca con cada push a `main`.
  [#74](https://github.com/Admaal/PropTech/pull/74)
- **Alerta de DLQ, ajustes:** se probó `auto_close` y `evaluation_missing_data`, la API los rechazó o
  no hacían falta, y se volvió a la configuración por defecto, que cierra el incidente sola en
  ~1 minuto. [#71](https://github.com/Admaal/PropTech/pull/71),
  [#72](https://github.com/Admaal/PropTech/pull/72),
  [#73](https://github.com/Admaal/PropTech/pull/73)
- **Estado remoto, alerta de DLQ y quota project:** el estado de Terraform vive en un bucket
  privado y versionado, hay una alerta por email cuando un análisis llega a la DLQ, y el
  `terraform plan` completo ya funciona. [#66](https://github.com/Admaal/PropTech/pull/66)
- **Corte a Pub/Sub:** el server publica los análisis en el topic y mcp-ai los recibe por push
  autenticado con OIDC; el permiso HTTP de la cuenta del server se retira.
  [#65](https://github.com/Admaal/PropTech/pull/65)
- **Transporte de análisis por Pub/Sub con DLQ:** topics, suscripción push, reintentos y
  resultados `2xx`/`5xx` según el tipo de fallo. [ADR-008](adr/008-transporte-analisis-pubsub.md).
  [#64](https://github.com/Admaal/PropTech/pull/64)
- **Tope diario de peticiones a Gemini** por modelo y tier, aplicado con preferencias de
  Cloud Quotas. [#61](https://github.com/Admaal/PropTech/pull/61),
  [#62](https://github.com/Admaal/PropTech/pull/62),
  [#63](https://github.com/Admaal/PropTech/pull/63)

## 2026-11-14

### Funcionalidad
- **Correlación de `requestId`** entre server y mcp-ai, con logs JSON de lista cerrada de
  campos. [#60](https://github.com/Admaal/PropTech/pull/60)

### Correcciones
- **IDs del seed con zod v4:** `z.string().uuid()` rechazaba los IDs de la demo y el dashboard
  se quedaba cargando; se usa `z.guid()`. [#58](https://github.com/Admaal/PropTech/pull/58)
- **Cuota diaria configurada:** el servicio de subidas usa `DAILY_ANALYSIS_QUOTA` en lugar de
  un mínimo fijo de 3. [#57](https://github.com/Admaal/PropTech/pull/57)
- **CI:** advisories de severidad alta y crítica, y migración a zod v4.
  [#53](https://github.com/Admaal/PropTech/pull/53)

### Documentación
- **README para revisores**, tabla de decisiones y renumeración del ADR de capas a 007.
  [#59](https://github.com/Admaal/PropTech/pull/59)
