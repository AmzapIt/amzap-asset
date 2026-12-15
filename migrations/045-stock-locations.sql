-- =========================================================
-- 045 Multiple stock locations (คลัง) and a default stock per category
--   locations.is_stock: the location is a stock room. "In Stock" assets live in a stock room
--     and can be issued/assigned from any stock room (not only คลัง IT).
--   The IT stock (asset_inventory_settings.it_stock_location_id) is always a stock room.
--   Adds ห้องช่าง and คลังเก็บของ as top-level stock rooms (move them under a site later if needed).
--   asset_categories.default_stock_location_id: stock pre-selected when receiving items of that category
--     อุปกรณ์ IT → คลัง IT · เครื่องจักร → ห้องช่าง · อุปกรณ์สำนักงาน → คลังเก็บของ
-- Additive only; existing assets, documents and history are unchanged. Rerunnable.
-- =========================================================

BEGIN;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS is_stock boolean NOT NULL DEFAULT false;

UPDATE public.locations l
SET is_stock = true
FROM public.asset_inventory_settings s
WHERE s.singleton AND s.it_stock_location_id = l.id AND NOT l.is_stock;

INSERT INTO public.locations (name, is_active, is_stock)
SELECT v.name, true, true
FROM (VALUES ('ห้องช่าง'), ('คลังเก็บของ')) AS v(name)
WHERE NOT EXISTS (SELECT 1 FROM public.locations l WHERE l.name = v.name AND l.parent_id IS NULL);

UPDATE public.locations SET is_stock = true
WHERE parent_id IS NULL AND name IN ('ห้องช่าง', 'คลังเก็บของ') AND NOT is_stock;

ALTER TABLE public.asset_categories
  ADD COLUMN IF NOT EXISTS default_stock_location_id bigint REFERENCES public.locations(id) ON DELETE RESTRICT;

UPDATE public.asset_categories c
SET default_stock_location_id = l.id
FROM public.locations l
WHERE c.default_stock_location_id IS NULL
  AND l.parent_id IS NULL
  AND l.name = CASE c.name
    WHEN 'อุปกรณ์ IT' THEN 'คลัง IT'
    WHEN 'เครื่องจักร' THEN 'ห้องช่าง'
    WHEN 'อุปกรณ์สำนักงาน' THEN 'คลังเก็บของ'
  END;

-- รับเข้าหลายชิ้นในครั้งเดียว: จดเลขชุดรับเข้าไว้ที่ใบรับของแต่ละชิ้น เพื่อย้อนดูว่ารับมาด้วยกัน
ALTER TABLE public.asset_stock_receipts
  ADD COLUMN IF NOT EXISTS batch_id uuid;
CREATE INDEX IF NOT EXISTS idx_asset_stock_receipts_batch_id ON public.asset_stock_receipts(batch_id) WHERE batch_id IS NOT NULL;

-- ใบรับคืน/รับเข้า: คลังปลายทาง (ใบเก่าเป็น NULL = คลัง IT ตามเดิม)
ALTER TABLE public.asset_stock_receipts
  ADD COLUMN IF NOT EXISTS stock_location_id bigint REFERENCES public.locations(id) ON DELETE RESTRICT;

COMMIT;
