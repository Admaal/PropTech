# Desarrollo, tests y operación de la demo

Detalle para quien quiera levantar, probar o desplegar el proyecto. El resumen está en el [README](../README.md).

## Requisitos previos

- Node.js 22+
- pnpm 10.28.0
- Cuenta [Supabase](https://supabase.com)
- Docker (opcional, para compose)

## Configuración

1. Clona el repositorio e instala dependencias:

```bash
pnpm install
```

2. Configura `.env` en la raíz (copia desde `.env.example`) y `apps/web/.env.local` (copia desde `apps/web/.env.example`). Next.js solo lee variables `NEXT_PUBLIC_*` desde `apps/web/`.

3. Compila el paquete compartido:

```bash
pnpm --filter @proptech/shared build
```

## Desarrollo local

```bash
pnpm dev
```

- Frontend: http://localhost:3000
- Server: http://localhost:3001/health
- MCP-AI: http://localhost:3002/health

### Local vs producción

| Variable | Desarrollo local | Producción (Cloud Run) |
|----------|------------------|------------------------|
| `DAILY_ANALYSIS_QUOTA` | `3` | `3` |
| Registro | Eliminado de la UI | Deshabilitado en Supabase |

### Variables obligatorias

- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (API server y web)
- `SUPABASE_SERVICE_ROLE_KEY` (solo mcp-ai, nunca en el browser)
- `GEMINI_API_KEY` — [Google AI Studio](https://aistudio.google.com/apikey)
- `INTERNAL_SERVICE_KEY` — clave compartida server ↔ mcp-ai

Modelos Gemini vigentes: consulta [Google AI Studio](https://aistudio.google.com/) o define `GEMINI_MODEL` en `.env`.

## Docker Compose

```bash
docker compose up --build
```

Levanta server (`:3001`), mcp-ai (`:3002`) y web (`:3000`). Requiere `.env` configurado.
El puerto mcp-ai queda ligado a loopback en Compose y no se publica en la red local.

## Demo pública

### Cuentas de prueba

| Usuario | Organización | Propiedades |
|---------|--------------|-------------|
| `demo-a@test.com` | Inmobiliaria Centro | 12 |
| `demo-b@test.com` | Gestión Norte | 8 |

Las dos cuentas tienen rol `member`: consultan y suben PDFs, pero no crean ni borran inmuebles.

La contraseña demo se configura en el **servidor** (`DEMO_USER_PASSWORD` en Vercel o `.env.local` de web) y **no debe subirse al repositorio** ni exponerse con `NEXT_PUBLIC_*`.

El login muestra botones de acceso rápido para Demo A y Demo B. El registro no está disponible (Supabase sign-ups deshabilitado).

### Límites de protección

| Protección | Límite |
|------------|--------|
| Registro de usuarios | Deshabilitado en Supabase |
| Análisis IA | 3 por organización y día |
| Subidas PDF | 5 por usuario y hora |
| Platform admin | Sin cuota ni límite de subidas |
| API global | 100 peticiones / 15 min por IP |
| Archivos | Solo PDF válido (`%PDF-`), máx. 10 MB |

**Coste:** el objetivo es 0 €/mes. Un presupuesto de GCP solo avisa, no corta el gasto, así que lo que lo mantiene bajo es la combinación de estos límites:

- **Cloud Run sin instancias mínimas** (`min_instance_count = 0`): no hay coste en reposo.
- **Cuota de análisis:** 3 por organización y día, aplicada en la base de datos.
- **Tope de Gemini:** 150 peticiones al día por modelo (preferencias de Cloud Quotas en Terraform), que Google aplica rechazando el exceso.
- **Imágenes de Cloud Run:** una política de limpieza de Artifact Registry conserva las 5 últimas versiones de cada imagen y borra las de más de 7 días, para que el almacenamiento no crezca con cada despliegue.
- **Alertas:** presupuesto de GCP de 1 €/mes con avisos al 50 % y al 100 %, y una alerta por email si un análisis llega a la DLQ.

### Checklist antes de publicar

1. Supabase Auth → desactivar sign ups y exigir la contraseña actual para cambiarla
2. Gemini → tope diario de peticiones por modelo (`gemini_daily_request_cap` en Terraform)
3. GCP Billing → presupuesto de 1 €/mes con alertas (Terraform)
4. `DAILY_ANALYSIS_QUOTA=3` en Cloud Run (Terraform)

Guía GCP: **[docs/gcp-setup.md](gcp-setup.md)**  
Guía deploy completa: **[docs/demo-deploy.md](demo-deploy.md)**

## Tests

```bash
pnpm scan:secrets                  # árbol, .env locales e historial, sin valores
pnpm check:docs                    # enlaces Markdown locales
pnpm test:contracts                # RLS, migraciones, IAM y rollback
pnpm test:db                       # RLS, cuota y 00017 en un Postgres desechable (Docker)
pnpm test                          # suites unitarias de todos los paquetes
pnpm --filter @proptech/shared test   # schemas Zod
pnpm --filter @proptech/mcp-ai test   # validación respuesta Gemini
pnpm --filter @proptech/server test   # PDF/cuotas + RLS cross-org (integración explícita)
pnpm test:e2e                         # smoke + upload mockeado (sin cuota ni IA)
pnpm test:e2e:full                    # admin + upload real + IA (manual o workflow semanal)
```

Para ejecutar la integración Supabase, define `RUN_SUPABASE_INTEGRATION=true` y
`DEMO_USER_PASSWORD`. El test negativo de `member` usa por defecto
`demo-member@test.com` en la org seed `11111111-1111-1111-1111-111111111111`,
con la misma contraseña demo (se puede sobrescribir con `MEMBER_USER_*`).

Incluye aislamiento RLS entre `demo-a` y `demo-b`, permisos negativos de `member`,
validación de PDF/cuotas, idempotencia y cuota atómica de uploads (`pnpm test:db`), recuperación de
jobs IA, schemas compartidos, parsing de salida Gemini y E2E Playwright:

| Comando | Qué valida | Cuándo |
|---------|------------|--------|
| `pnpm test:e2e` | Login, dashboard, ficha, flujo UI de upload **mockeado** | CI en push a `main` y PRs del repo |
| `pnpm test:e2e:full` | Upload real + análisis IA completo (cuenta admin) | Manual o workflow semanal |

Variables E2E: `DEMO_USER_PASSWORD` (CI), `E2E_BASE_URL` (opcional), `PLATFORM_ADMIN_PASSWORD` (full-stack).

### Validación antes de publicar

Desde un clon limpio, con Docker Desktop iniciado para los tres builds de imagen:

```bash
pnpm install --frozen-lockfile
pnpm scan:secrets
pnpm check:docs
pnpm test:contracts
pnpm test:db
pnpm audit --audit-level high
pnpm lint
pnpm typecheck
pnpm test
pnpm build
docker build -f apps/server/Dockerfile -t proptech-server:check .
docker build -f services/mcp-ai/Dockerfile -t proptech-mcp-ai:check .
docker build -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
  --build-arg NEXT_PUBLIC_API_URL=http://localhost:3001 \
  -t proptech-web:check .
```

## CI

GitHub Actions (`.github/workflows/ci.yml`): auditoría de dependencias, escaneo de
secretos en árbol e historial, enlaces públicos, contratos de infraestructura,
Terraform, builds Docker, typecheck, lint, tests unitarios y RLS.

E2E smoke + upload mockeado en push a `main` y en **pull requests del mismo repositorio** (sin consumir cuota demo ni Gemini).

Full-stack con IA real: workflow manual/semanal `.github/workflows/e2e-full-stack.yml` (requiere secret `PLATFORM_ADMIN_PASSWORD`).

Para tests RLS en CI, configura en GitHub **Settings → Secrets and variables → Actions**:

| Secret / variable | Uso |
|-------------------|-----|
| `SUPABASE_URL` o variable `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_ANON_KEY` o variable `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key (pública; puede ser variable) |
| `DEMO_USER_PASSWORD` | Login demo-a / demo-b / demo-member en tests RLS y E2E |
| `MEMBER_USER_EMAIL` / `MEMBER_USER_PASSWORD` / `MEMBER_ORGANIZATION_ID` | Opcionales: sobrescriben la identidad member de seed (`demo-member@test.com`) |

En pull requests externas la integración Supabase no puede usar secretos; en
`main`/`master` el gate RLS requiere `DEMO_USER_PASSWORD` (y la URL/anon key).
La identidad `member` es la de seed (`demo-member@test.com`) salvo override.

## Usuarios de la demo

Script usuarios demo: crear cuentas `demo-a@test.com` / `demo-b@test.com` en Supabase Auth con la misma contraseña que `DEMO_USER_PASSWORD` y ejecutar el seed SQL (`supabase/seed.sql`, idempotente: se puede repetir sin duplicar datos). Después vincúlalas con una copia de `supabase/scripts/link-demo-users.sql.example` y ejecuta `supabase/scripts/harden-demo-users.sql`.
