-- =========================================================
-- 039 Activity log (Settings → Log การใช้งาน)
--   activity_events: one row per user action, written by the API after the action succeeds.
--   It is a separate log: clearing it never touches assets, stock, documents or numbers.
--   Names are stored as snapshots so the log still reads correctly after records change.
--   Passwords, product keys and other secrets are never written here.
-- Rerunnable.
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.activity_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  category varchar(20) NOT NULL CHECK (category IN
    ('document', 'asset', 'accessory', 'label', 'employee', 'license', 'consumable',
     'master', 'account', 'login', 'settings', 'system')),
  action varchar(120) NOT NULL,
  ref varchar(200),
  href varchar(300),
  employee_id bigint,
  employee_name varchar(200),
  detail varchar(1000),
  actor_account_id bigint REFERENCES public.app_accounts(id) ON DELETE SET NULL,
  actor_name varchar(200)
);

CREATE INDEX IF NOT EXISTS activity_events_time_idx ON public.activity_events (occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS activity_events_category_idx ON public.activity_events (category, occurred_at DESC, id DESC);

COMMIT;
