-- =========================================================
-- 047 Roles and permissions
--   roles: Admin / IT Staff / Read-only (system roles) and any role added later in Settings.
--   role_permissions: which permission keys (lib/permissions.js) each role has.
--   Admin always has every permission in code; its rows here are not needed.
--   Seeds IT Staff and Read-only with exactly the permissions they had before this change,
--   so nothing changes for existing accounts.
--   app_accounts.role: the fixed CHECK list is replaced by a foreign key to roles(name)
--   (ON UPDATE CASCADE so renaming a role updates its accounts).
-- Additive; rerunnable (seed only inserts missing rows).
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.roles (
  id bigserial PRIMARY KEY,
  name varchar(50) NOT NULL UNIQUE CHECK (btrim(name) <> ''),
  description text,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id bigint NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission varchar(60) NOT NULL,
  PRIMARY KEY (role_id, permission)
);

INSERT INTO public.roles (name, description, is_system) VALUES
  ('Admin', 'ทำได้ทุกอย่าง (สิทธิ์ครบเสมอ)', true),
  ('IT Staff', 'งานประจำวันของทีม IT', true),
  ('Read-only', 'ดูข้อมูลได้อย่างเดียว', true)
ON CONFLICT (name) DO NOTHING;

-- seed เฉพาะ role ที่ยังไม่เคยมีสิทธิ์ (รันซ้ำไม่ทับค่าที่ปรับไปแล้ว)
INSERT INTO public.role_permissions (role_id, permission)
SELECT r.id, v.permission
FROM (VALUES
  ('IT Staff', 'asset.view'),
  ('IT Staff', 'asset.receive'),
  ('IT Staff', 'asset.edit'),
  ('IT Staff', 'asset.dispose'),
  ('IT Staff', 'asset.issue'),
  ('IT Staff', 'asset.return'),
  ('IT Staff', 'accessory.view'),
  ('IT Staff', 'accessory.manage'),
  ('IT Staff', 'license.view'),
  ('IT Staff', 'license.manage'),
  ('IT Staff', 'license.key'),
  ('IT Staff', 'employee.view'),
  ('IT Staff', 'offboarding.process'),
  ('IT Staff', 'label.print'),
  ('IT Staff', 'count.view'),
  ('IT Staff', 'count.manage'),
  ('IT Staff', 'verification.view'),
  ('IT Staff', 'verification.manage'),
  ('IT Staff', 'requisition.manage'),
  ('IT Staff', 'report.export'),
  ('IT Staff', 'master.manage'),
  ('Read-only', 'asset.view'),
  ('Read-only', 'accessory.view'),
  ('Read-only', 'license.view'),
  ('Read-only', 'employee.view'),
  ('Read-only', 'count.view'),
  ('Read-only', 'verification.view'),
  ('Read-only', 'report.export')
) AS v(role_name, permission)
JOIN public.roles r ON r.name = v.role_name
WHERE NOT EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id)
ON CONFLICT DO NOTHING;

ALTER TABLE public.app_accounts DROP CONSTRAINT IF EXISTS app_accounts_role_check;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_accounts_role_fkey') THEN
    ALTER TABLE public.app_accounts
      ADD CONSTRAINT app_accounts_role_fkey FOREIGN KEY (role)
      REFERENCES public.roles(name) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

COMMIT;
