-- =========================================================
-- 042 Remove unused legacy objects
--   asset_code_backup_033: one-off copy of the old asset codes made by migration 033
--     (2026-11-17). Nothing reads it; the data is kept in the DB dumps in work/backups.
--   asset_audit_logs.changed_by / asset_documents.uploaded_by: employee ids from before
--     app accounts existed. changed_by_account_id / uploaded_by_account_id record who did it.
--     Both columns were empty in every row when this was written (2026-12-11).
-- Deploy the code that stops using these columns BEFORE running this file.
-- Stops without changing anything if either column has gained a value. Rerunnable.
-- =========================================================

BEGIN;

DO $$
DECLARE
  filled boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='asset_audit_logs' AND column_name='changed_by') THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.asset_audit_logs WHERE changed_by IS NOT NULL)' INTO filled;
    IF filled THEN
      RAISE EXCEPTION 'asset_audit_logs.changed_by has values; not dropping';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='asset_documents' AND column_name='uploaded_by') THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.asset_documents WHERE uploaded_by IS NOT NULL)' INTO filled;
    IF filled THEN
      RAISE EXCEPTION 'asset_documents.uploaded_by has values; not dropping';
    END IF;
  END IF;
END $$;

DROP TABLE IF EXISTS public.asset_code_backup_033;
ALTER TABLE public.asset_audit_logs DROP COLUMN IF EXISTS changed_by;
ALTER TABLE public.asset_documents DROP COLUMN IF EXISTS uploaded_by;

COMMIT;
