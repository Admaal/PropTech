-- Las cuentas demo son públicas: member, y solo en su organización del seed.
-- Idempotente. Ejecutar en el SQL Editor de Supabase.

BEGIN;

WITH demo (email, organization_id) AS (
  VALUES
    ('demo-a@test.com', '11111111-1111-1111-1111-111111111111'::uuid),
    ('demo-b@test.com', '22222222-2222-2222-2222-222222222222'::uuid)
)
UPDATE public.organization_members m
SET role = 'member'
FROM demo
JOIN auth.users u ON u.email = demo.email
WHERE m.user_id = u.id AND m.organization_id = demo.organization_id;

-- Fuera de la organización personal que les creó el alta (donde eran admin).
WITH demo (email, organization_id) AS (
  VALUES
    ('demo-a@test.com', '11111111-1111-1111-1111-111111111111'::uuid),
    ('demo-b@test.com', '22222222-2222-2222-2222-222222222222'::uuid)
)
DELETE FROM public.organization_members m
USING demo
JOIN auth.users u ON u.email = demo.email
WHERE m.user_id = u.id AND m.organization_id <> demo.organization_id;

COMMIT;
