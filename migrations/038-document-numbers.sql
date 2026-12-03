-- =========================================================
-- 038 Document numbers and issued-document log
--   REQ-2026-0001 / HO-2026-0001 / RT-2026-0001 (sequence restarts each year, Bangkok time)
--   document_counters: one row per (prefix, year); incremented inside the issuing transaction
--   issued_documents: log of handover forms, return forms and Excel/PDF exports
--     (requisitions and verification forms already keep their own records)
--   asset_requisitions.document_no: existing requisitions are renumbered once, in id order
-- Rerunnable: tables/columns are created only if missing; the backfill runs only
-- when the column is first added.
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.document_counters (
  prefix varchar(10) NOT NULL,
  year integer NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  last_no integer NOT NULL CHECK (last_no >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prefix, year)
);

CREATE TABLE IF NOT EXISTS public.issued_documents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  doc_type varchar(20) NOT NULL CHECK (doc_type IN ('HO', 'RT', 'EXPORT_XLSX', 'EXPORT_PDF')),
  document_no varchar(30) UNIQUE,
  user_id bigint REFERENCES public."user"(id) ON DELETE SET NULL,
  user_name text,
  asset_ids bigint[] NOT NULL DEFAULT '{}',
  asset_codes text[] NOT NULL DEFAULT '{}',
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  issued_by_account_id bigint REFERENCES public.app_accounts(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  -- Handover and return forms always carry a number; exports never do
  CHECK ((doc_type IN ('HO', 'RT')) = (document_no IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS issued_documents_issued_at_idx ON public.issued_documents (issued_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS issued_documents_user_idx ON public.issued_documents (user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'asset_requisitions' AND column_name = 'document_no'
  ) THEN
    ALTER TABLE public.asset_requisitions ADD COLUMN document_no varchar(30);

    -- Number existing requisitions per Bangkok creation year, oldest first
    WITH numbered AS (
      SELECT id,
        extract(year FROM created_at AT TIME ZONE 'Asia/Bangkok')::int AS y,
        row_number() OVER (
          PARTITION BY extract(year FROM created_at AT TIME ZONE 'Asia/Bangkok') ORDER BY id
        ) AS n
      FROM public.asset_requisitions
    )
    UPDATE public.asset_requisitions r
    SET document_no = 'REQ-' || numbered.y || '-' || lpad(numbered.n::text, greatest(4, length(numbered.n::text)), '0')
    FROM numbered WHERE numbered.id = r.id;

    INSERT INTO public.document_counters (prefix, year, last_no)
    SELECT 'REQ', extract(year FROM created_at AT TIME ZONE 'Asia/Bangkok')::int, count(*)
    FROM public.asset_requisitions GROUP BY 2
    ON CONFLICT (prefix, year) DO UPDATE SET last_no = greatest(public.document_counters.last_no, EXCLUDED.last_no);
  END IF;
END $$;

-- Nullable so code deployed before this migration can still save; new rows get a number from the app
CREATE UNIQUE INDEX IF NOT EXISTS asset_requisitions_document_no_key
  ON public.asset_requisitions (document_no) WHERE document_no IS NOT NULL;

COMMIT;
