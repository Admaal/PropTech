# Config de la valla de Proptech. El comando de actualizacion del kit sustituye
# scripts/gates.ps1 (el motor) y nunca toca este fichero.

# server, web y mcp-ai importan el dist de shared: se compila antes de comprobar nada.
$BuildShared = "pnpm --filter @proptech/shared build"

# Bucle rapido: tipos. ESLint tarda mas y va en full y en CI.
$LintCommand = "$BuildShared && pnpm typecheck"
$FastTestCommand = "$BuildShared && pnpm test && pnpm test:contracts"
# Solo tests: `verify` repite estas rutas en CI para reproducir el RED, y un fallo de
# lint o de tipos contaria como un RED que no lo es.
$FastRoutes = @(
  @{ Prefix = "packages/shared/"; Command = "pnpm --filter @proptech/shared test" },
  @{ Prefix = "apps/server/"; Command = "$BuildShared && pnpm --filter @proptech/server test" },
  @{ Prefix = "apps/web/"; Command = "$BuildShared && pnpm --filter @proptech/web test" },
  @{ Prefix = "services/mcp-ai/"; Command = "$BuildShared && pnpm --filter @proptech/mcp-ai test" },
  # Postgres desechable: necesita Docker.
  @{ Prefix = "supabase/tests/"; Command = "pnpm test:db" },
  @{ Prefix = "supabase/"; Command = "pnpm test:contracts" },
  @{ Prefix = "infra/"; Command = "pnpm test:contracts" }
)
# Builds, Docker, Terraform, base de datos, secretos y E2E los corre ci.yml.
$FullCommands = @(
  $BuildShared,
  "pnpm typecheck",
  "pnpm lint",
  "pnpm test",
  "pnpm test:contracts",
  "pnpm check:docs"
)

# Sin mutation testing: casi todo es integracion (ADR-007, capas ligeras).
$MutationCommand = ""
$MutationTool = "none"
$MutationInFull = $false
$MutationRoot = ""
$PitIncrementalArg = ""
$DomainPaths = @()

# e2e/ corre contra la demo desplegada: volver el codigo atras en CI no lo pone en rojo.
$TestFilePattern = '(?i)^(?!e2e/).*(\.(test|spec)\.[^/]+$|(^|/)__tests__/|(^|/)tests?/)'
# Las paginas y componentes de la web se comprueban con ese E2E; su logica va en src/lib con test.
$RedExemptPatterns = @(
  '^e2e/',
  '^apps/web/src/(app|components)/.+\.tsx$',
  '^playwright\.config\.ts$',
  # Versiones y scripts: los cubren la suite, la auditoria y los builds de ci.yml.
  '(^|/)package\.json$',
  '(^|/)Dockerfile$'
)
