-- =========================================================
-- 041 Accessories in requisitions (ใบขอเบิก)
--   Requisition items may be Accessories (items[].category = 'accessory', stored in jsonb).
--   asset_requisition_issues: one row per accessory item issued from stock against a requisition
--     (unique per item key, so an item can never be issued twice).
--   requisition_id on employee_accessories / accessory_stock_movements links the holding and
--   stock history back to the requisition (REQ-…).
-- Existing rows are unchanged. Rerunnable.
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.asset_requisition_issues (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  requisition_id bigint NOT NULL REFERENCES public.asset_requisitions(id) ON DELETE RESTRICT,
  item_key uuid NOT NULL,
  employee_accessory_id bigint NOT NULL REFERENCES public.employee_accessories(id),
  stock_item_id bigint NOT NULL REFERENCES public.accessory_stock_items(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  issued_date date NOT NULL,
  returned_accessory_id bigint REFERENCES public.employee_accessories(id),
  returned_action varchar(10) CHECK (returned_action IN ('return', 'dispose')),
  issued_by_account_id bigint REFERENCES public.app_accounts(id) ON DELETE SET NULL,
  issued_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_requisition_issues_item_once UNIQUE (requisition_id, item_key),
  CONSTRAINT asset_requisition_issues_returned_pair CHECK ((returned_accessory_id IS NULL) = (returned_action IS NULL))
);

ALTER TABLE public.employee_accessories
  ADD COLUMN IF NOT EXISTS requisition_id bigint REFERENCES public.asset_requisitions(id);
ALTER TABLE public.accessory_stock_movements
  ADD COLUMN IF NOT EXISTS requisition_id bigint REFERENCES public.asset_requisitions(id);

CREATE INDEX IF NOT EXISTS idx_employee_accessories_requisition ON public.employee_accessories(requisition_id) WHERE requisition_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_accessory_movements_requisition ON public.accessory_stock_movements(requisition_id) WHERE requisition_id IS NOT NULL;

COMMIT;
