-- Las reglas de subida viven en las tablas: valen entre por la RPC, por PostgREST o por la API.
--
-- Antes de ejecutar en una base con datos, esta consulta debe devolver 0 filas
-- (si devuelve alguna, la migración entera se rechaza y no cambia nada):
--
--   SELECT id, organization_id, storage_path FROM public.documents
--   WHERE storage_path !~ ('^' || organization_id::text
--     || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' || id::text || '\.pdf$');
--
-- Rollback: supabase/rollback/00017-rollback.sql
-- Comprobación: supabase/scripts/verify-00017.sql

BEGIN;

-- ── documents: la ruta es la de la propia organización y el propio documento ──
-- El worker descarga storage_path con service_role, así que no puede ser libre.

ALTER TABLE public.documents
  ADD CONSTRAINT documents_storage_path_check CHECK (
    storage_path ~ ('^' || organization_id::text
      || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' || id::text || '\.pdf$')
  );

-- ── document_analyses: cuota diaria que no depende de las filas existentes ───

CREATE TABLE private.analysis_quota_usage (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  usage_day DATE NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (organization_id, usage_day)
);

REVOKE ALL ON private.analysis_quota_usage FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.enforce_analysis_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Procesos sin usuario (service_role, SQL Editor, seed): sin cambios.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Los fija la base de datos, no el cliente.
  NEW.created_at := now();
  NEW.attempt_count := 0;
  NEW.lease_until := NULL;
  NEW.next_retry_at := NULL;
  NEW.last_attempt_at := NULL;

  IF EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.user_id = auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- Organización ajena: que la rechace RLS, sin revelar ni consumir su cupo.
  IF NEW.organization_id NOT IN (SELECT private.user_organization_ids()) THEN
    RETURN NEW;
  END IF;

  -- El upsert bloquea la fila del día: dos altas a la vez no pasan del límite.
  INSERT INTO private.analysis_quota_usage AS q (organization_id, usage_day, used)
  VALUES (NEW.organization_id, (now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT (organization_id, usage_day)
  DO UPDATE SET used = q.used + 1 WHERE q.used < 3;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUOTA_EXCEEDED';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_analysis_quota() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enforce_analysis_quota
  BEFORE INSERT ON public.document_analyses
  FOR EACH ROW EXECUTE FUNCTION private.enforce_analysis_quota();

-- Lo ya creado hoy cuenta. Va después del trigger, que bloquea altas hasta el COMMIT.
INSERT INTO private.analysis_quota_usage (organization_id, usage_day, used)
SELECT organization_id, (now() AT TIME ZONE 'UTC')::date, count(*)
FROM public.document_analyses
WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
GROUP BY organization_id;

-- El cliente solo marca el fallo al encolar; el resto lo escribe el worker.
REVOKE UPDATE ON public.document_analyses FROM anon, authenticated;
GRANT UPDATE (status, error_message, completed_at) ON public.document_analyses TO authenticated;

-- ── Altas reservadas a admins ───────────────────────────────────────────────

DROP POLICY IF EXISTS properties_insert ON public.properties;
CREATE POLICY properties_insert ON public.properties
  FOR INSERT WITH CHECK (private.user_is_org_admin(organization_id));

DROP POLICY IF EXISTS candidates_insert ON public.candidates;
CREATE POLICY candidates_insert ON public.candidates
  FOR INSERT WITH CHECK (private.user_is_org_admin(organization_id));

-- Las políticas de escritura de 00010 se consultan a sí mismas (recursión infinita)
-- y no hay función de invitar: los miembros no se gestionan desde el cliente.
DROP POLICY IF EXISTS org_members_insert ON public.organization_members;
DROP POLICY IF EXISTS org_members_update ON public.organization_members;
DROP POLICY IF EXISTS org_members_delete ON public.organization_members;

-- ── Storage: quien sube un PDF puede retirarlo si ningún documento lo usa ───
-- Es la limpieza que hace la API cuando el alta falla o la petición se repite.

CREATE POLICY documents_storage_delete_orphan ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documents'
    AND owner_id = (SELECT auth.uid())::text
    AND (storage.foldername(name))[1] IN (
      SELECT org_id::text FROM private.user_organization_ids() AS org_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.documents d WHERE d.storage_path = storage.objects.name
    )
  );

COMMIT;
