-- Storage: como mucho 5 PDFs nuevos por organización y día (UTC), salvo platform admins.
-- La cuota de análisis es 3 al día y la API borra el PDF de los intentos que la superan,
-- así que el uso normal no llega al tope; quien suba directo a Storage, sí.
--
-- Rollback: supabase/rollback/00019-rollback.sql

BEGIN;

CREATE FUNCTION private.can_upload_document(p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.user_id = auth.uid())
    OR (
      SELECT count(*)
      FROM storage.objects o
      WHERE o.bucket_id = 'documents'
        AND o.name LIKE p_organization_id::text || '/%'
        AND o.created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    ) < 5;
$$;

REVOKE ALL ON FUNCTION private.can_upload_document(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_upload_document(UUID) TO authenticated;

-- La de 00014 más el tope.
DROP POLICY IF EXISTS documents_storage_insert ON storage.objects;

CREATE POLICY documents_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1]::UUID IN (
      SELECT private.user_organization_ids()
    )
    AND EXISTS (
      SELECT 1
      FROM public.properties p
      WHERE p.id = (storage.foldername(name))[2]::UUID
        AND p.organization_id = (storage.foldername(name))[1]::UUID
    )
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    AND private.can_upload_document((storage.foldername(name))[1]::UUID)
  );

COMMIT;
