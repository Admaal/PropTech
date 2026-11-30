-- Rollback manual de la migración 00017.
-- Reabre los agujeros que cerraba (rutas libres, cuota saltable): usar solo para
-- recuperar el servicio. Las políticas org_members_* vuelven con su recursión.

BEGIN;

DROP POLICY IF EXISTS documents_storage_delete_orphan ON storage.objects;

DROP TRIGGER IF EXISTS enforce_analysis_quota ON public.document_analyses;
DROP FUNCTION IF EXISTS private.enforce_analysis_quota();
DROP TABLE IF EXISTS private.analysis_quota_usage;

ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_storage_path_check;

REVOKE UPDATE (status, error_message, completed_at)
  ON public.document_analyses FROM authenticated;
GRANT UPDATE ON public.document_analyses TO anon, authenticated;

DROP POLICY IF EXISTS properties_insert ON public.properties;
CREATE POLICY properties_insert ON public.properties
  FOR INSERT WITH CHECK (organization_id IN (SELECT private.user_organization_ids()));

DROP POLICY IF EXISTS candidates_insert ON public.candidates;
CREATE POLICY candidates_insert ON public.candidates
  FOR INSERT WITH CHECK (organization_id IN (SELECT private.user_organization_ids()));

CREATE POLICY org_members_insert ON public.organization_members
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = organization_members.organization_id
        AND om.user_id = auth.uid()
        AND om.role = 'admin'
    )
    AND role = 'member'
    AND user_id <> auth.uid()
  );

CREATE POLICY org_members_update ON public.organization_members
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = organization_members.organization_id
        AND om.user_id = auth.uid()
        AND om.role = 'admin'
    )
  )
  WITH CHECK (
    role IN ('admin', 'member')
    AND EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = organization_members.organization_id
        AND om.user_id = auth.uid()
        AND om.role = 'admin'
    )
  );

CREATE POLICY org_members_delete ON public.organization_members
  FOR DELETE USING (
    EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = organization_members.organization_id
        AND om.user_id = auth.uid()
        AND om.role = 'admin'
    )
  );

COMMIT;
