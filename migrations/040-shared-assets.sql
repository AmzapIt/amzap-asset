-- =========================================================
-- 040 Shared assets (Asset ส่วนกลาง) and rooms
--   locations.parent_id: a room belongs to a site (one level only)
--   location_label(id): "Amzap โรงงาน 2 › ห้องประชุมใหญ่" for display
--   asset_assignments.assignment_type:
--     employee (default, unchanged) → assigned_to required
--     shared   → no employee, location required, department_id = responsible department (optional)
-- Existing rows become 'employee' and keep working exactly as before. Rerunnable.
-- =========================================================

BEGIN;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS parent_id bigint REFERENCES public.locations(id) ON DELETE RESTRICT;

ALTER TABLE public.locations DROP CONSTRAINT IF EXISTS chk_locations_parent_not_self;
ALTER TABLE public.locations ADD CONSTRAINT chk_locations_parent_not_self CHECK (parent_id IS NULL OR parent_id <> id);

CREATE INDEX IF NOT EXISTS idx_locations_parent_id ON public.locations(parent_id);

-- ห้องซ้อนได้ชั้นเดียว: สาขา → ห้อง (ห้องมีห้องย่อยไม่ได้ และสาขาที่มีห้องย้ายไปเป็นห้องของที่อื่นไม่ได้)
CREATE OR REPLACE FUNCTION public.check_location_parent()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.locations WHERE id = NEW.parent_id AND parent_id IS NOT NULL) THEN
      RAISE EXCEPTION 'ห้องต้องอยู่ภายใต้สาขาเท่านั้น (เลือกห้องเป็นสาขาไม่ได้)';
    END IF;
    IF EXISTS (SELECT 1 FROM public.locations WHERE parent_id = NEW.id) THEN
      RAISE EXCEPTION 'สถานที่นี้มีห้องย่อยอยู่ จึงย้ายไปเป็นห้องของสาขาอื่นไม่ได้';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_check_location_parent ON public.locations;
CREATE TRIGGER trg_check_location_parent BEFORE INSERT OR UPDATE OF parent_id ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.check_location_parent();

CREATE OR REPLACE FUNCTION public.location_label(p_id bigint)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN parent.id IS NULL THEN l.name ELSE parent.name || ' › ' || l.name END
  FROM public.locations l LEFT JOIN public.locations parent ON parent.id = l.parent_id
  WHERE l.id = p_id
$$;

ALTER TABLE public.asset_assignments
  ADD COLUMN IF NOT EXISTS assignment_type varchar(10) NOT NULL DEFAULT 'employee';

ALTER TABLE public.asset_assignments ALTER COLUMN assigned_to DROP NOT NULL;

ALTER TABLE public.asset_assignments DROP CONSTRAINT IF EXISTS chk_asset_assignments_type;
ALTER TABLE public.asset_assignments ADD CONSTRAINT chk_asset_assignments_type CHECK (
  (assignment_type = 'employee' AND assigned_to IS NOT NULL)
  OR (assignment_type = 'shared' AND assigned_to IS NULL AND location_id IS NOT NULL)
);

COMMIT;
