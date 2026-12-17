-- =========================================================
-- 046 Deleted assets archive
--   An Admin can delete an asset (wrong entry / duplicate) as long as nobody holds it.
--   Before deleting, the app copies the asset row and every related record
--   (assignments, movements, receipts, audit logs, maintenance, photos, label prints,
--   counts, offboarding items, license seats) into deleted_assets.snapshot (jsonb),
--   then removes them in the same transaction.
-- Additive only; no existing table changes. Rerunnable.
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.deleted_assets (
  id bigserial PRIMARY KEY,
  asset_id bigint NOT NULL,
  asset_code text NOT NULL,
  asset_name text,
  serial_number text,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  snapshot jsonb NOT NULL,
  deleted_by_account_id bigint REFERENCES public.app_accounts(id) ON DELETE SET NULL,
  deleted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS deleted_assets_code_idx ON public.deleted_assets (asset_code);
CREATE INDEX IF NOT EXISTS deleted_assets_deleted_at_idx ON public.deleted_assets (deleted_at DESC);

COMMIT;
