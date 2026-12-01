-- Solo lectura. Tras 00017 y harden-demo-users.sql, todas las filas deben decir ok = true.

SELECT check_name, ok
FROM (
  VALUES
    ('documents: ruta restringida', EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.documents'::regclass
        AND conname = 'documents_storage_path_check' AND convalidated)),
    ('cuota: trigger activo', EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgrelid = 'public.document_analyses'::regclass
        AND tgname = 'enforce_analysis_quota' AND tgenabled = 'O')),
    ('cuota: contador creado y privado', COALESCE(
      NOT has_table_privilege(
        'authenticated', to_regclass('private.analysis_quota_usage'),
        'SELECT, INSERT, UPDATE, DELETE'),
      false)),
    ('análisis: el cliente no reescribe fecha ni reintentos',
      NOT has_column_privilege('authenticated', 'public.document_analyses', 'created_at', 'UPDATE')
      AND NOT has_column_privilege('authenticated', 'public.document_analyses', 'attempt_count', 'UPDATE')
      AND has_column_privilege('authenticated', 'public.document_analyses', 'status', 'UPDATE')),
    ('inmuebles y candidatos: alta solo de admin', (
      SELECT count(*) = 2 FROM pg_policies
      WHERE schemaname = 'public'
        AND policyname IN ('properties_insert', 'candidates_insert')
        AND with_check LIKE '%user_is_org_admin%')),
    ('miembros: sin escritura desde el cliente', NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'organization_members' AND cmd <> 'SELECT')),
    ('storage: borrado de huérfanos', EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname = 'documents_storage_delete_orphan')),
    ('demo: member y en una sola organización', NOT EXISTS (
      SELECT 1
      FROM public.organization_members m
      JOIN auth.users u ON u.id = m.user_id
      WHERE u.email IN ('demo-a@test.com', 'demo-b@test.com')
      GROUP BY u.id
      HAVING count(*) > 1 OR bool_or(m.role <> 'member')))
) AS checks (check_name, ok);
