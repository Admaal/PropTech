# ADR-011: Las reglas de subida se imponen en la base de datos

## Contexto

La anon key y el JWT de cualquier usuario, incluidas las cuentas demo, permiten hablar con
Supabase sin pasar por la API. Probado en un Postgres local con las migraciones del repositorio:

- La cuota solo se comprobaba dentro de `create_pending_document`. Insertando directo en
  `document_analyses` no había límite, y borrar análisis devolvía cupo.
- `documents.storage_path` era texto libre y el worker lo descarga con `service_role`: se podía
  apuntar a ficheros de otra organización.
- El cliente podía reescribir `created_at` y los contadores de reintento.
- Las políticas de escritura de `organization_members` se consultaban a sí mismas (recursión).

## Decisión

Las reglas viven en las tablas (migración `00017`):

- `CHECK` en `documents`: la ruta es `{su organización}/{uuid}/{id del documento}.pdf`.
- Trigger `BEFORE INSERT` en `document_analyses` (`SECURITY DEFINER`) que suma en
  `private.analysis_quota_usage` con un upsert atómico y corta en tres por organización y día
  UTC. Exentos los `platform_admin` y los procesos sin usuario.
- El trigger fija `created_at` y los campos de reintento; `authenticated` solo puede actualizar
  `status`, `error_message` y `completed_at`.
- Crear inmuebles y candidatos requiere admin. Los miembros no se gestionan desde el cliente.
- Quien sube un PDF puede borrarlo mientras ningún documento lo referencie.
- Las cuentas demo son `member`.

La RPC `create_pending_document` no cambia: sigue resolviendo idempotencia y atomicidad
([ADR-004](004-idempotencia-y-cuota-atomica-de-uploads.md)); su recuento queda como
comprobación previa y manda el trigger.

## Alternativas consideradas

- **Quitar `INSERT` a `authenticated` y hacer la RPC `SECURITY DEFINER`:** obliga a repetir a
  mano dentro de la función las comprobaciones que hoy hace RLS.
- **Contar filas dentro del trigger:** borrar devuelve cupo y dos altas a la vez pueden pasar
  las dos.
- **Que la API escriba con `service_role`:** amplía el alcance de la credencial privilegiada
  ([ADR-003](003-rls-y-service-role-aislado.md)).

## Consecuencias

- Borrar documentos ya no recupera cupo, tampoco para un admin de organización.
- Los tests de reglas de escritura corren contra un Postgres desechable (`pnpm test:db`), no
  contra el Supabase real, que ya no permite repetirlos sin agotar la cuota.
- La suite usa un sustituto mínimo del esquema `storage`: el comportamiento de Storage real se
  comprueba tras aplicar la migración.
- Un `member` todavía puede subir ficheros a Storage sin crear documento. Desde `00019` son
  como mucho 5 PDFs nuevos por organización y día (UTC), salvo platform admins: por encima de
  la cuota de 3, porque la API borra el PDF de los intentos rechazados. Dos subidas simultáneas
  pueden pasar el tope por una o dos.
