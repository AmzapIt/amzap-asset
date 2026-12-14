-- =========================================================
-- 043 Asset categories (หมวด) and per-type detail fields
--   asset_types.category: 'it' | 'machinery' | 'office'
--     Existing types all become 'it' (default) — prefixes and asset codes do not change.
--   assets.details: jsonb of type-specific fields for non-IT assets
--     (e.g. size, material, license plate). Keys are validated in lib/asset-categories.js.
--   Adds 6 non-IT types: MC, FAC, TL (machinery) · FN, OE, VH (office).
-- Rerunnable.
-- =========================================================

BEGIN;

ALTER TABLE public.asset_types
  ADD COLUMN IF NOT EXISTS category varchar(20) NOT NULL DEFAULT 'it';

ALTER TABLE public.asset_types DROP CONSTRAINT IF EXISTS chk_asset_types_category;
ALTER TABLE public.asset_types ADD CONSTRAINT chk_asset_types_category
  CHECK (category IN ('it', 'machinery', 'office'));

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.assets DROP CONSTRAINT IF EXISTS chk_assets_details_object;
ALTER TABLE public.assets ADD CONSTRAINT chk_assets_details_object
  CHECK (jsonb_typeof(details) = 'object');

INSERT INTO public.asset_types (name, prefix, category, is_active)
SELECT v.name, v.prefix, v.category, true
FROM (VALUES
  ('เครื่องจักร', 'MC', 'machinery'),
  ('ระบบสาธารณูปโภค', 'FAC', 'machinery'),
  ('เครื่องมือ/อุปกรณ์โรงงาน', 'TL', 'machinery'),
  ('เฟอร์นิเจอร์', 'FN', 'office'),
  ('อุปกรณ์สำนักงานอื่น', 'OE', 'office'),
  ('ยานพาหนะ', 'VH', 'office')
) AS v(name, prefix, category)
WHERE NOT EXISTS (
  SELECT 1 FROM public.asset_types t WHERE t.prefix = v.prefix OR t.name = v.name
);

COMMIT;
