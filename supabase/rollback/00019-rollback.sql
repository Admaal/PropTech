-- Deshace 00019: vuelve la política de subida de 00014, sin tope diario.

BEGIN;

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
  );

DROP FUNCTION IF EXISTS private.can_upload_document(UUID);

COMMIT;
