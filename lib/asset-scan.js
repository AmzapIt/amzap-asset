export class AssetWorkflowError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function workflowId(value, optional = false) {
  if (optional && (value == null || value === '')) return null;
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new AssetWorkflowError('รหัสรายการไม่ถูกต้อง');
  }
  return value;
}

// Keep the same legacy-holder exclusion as the Asset detail/offboarding pages.
export const assetHolderJoins = `
 LEFT JOIN LATERAL (
   SELECT assigned_to,assignment_type FROM public.asset_assignments
    WHERE asset_id=a.id AND returned_date IS NULL
    ORDER BY assigned_date DESC,id DESC LIMIT 1
 ) assignment ON true
 LEFT JOIN LATERAL (
   SELECT CASE
     WHEN assignment.assigned_to IS NOT NULL THEN assignment.assigned_to
     WHEN a.status='In Use' AND NOT EXISTS (
       SELECT 1 FROM public.asset_assignments h WHERE h.asset_id=a.id
     ) AND NOT EXISTS (
       SELECT 1 FROM public.employee_offboarding_items i
       JOIN public.employee_offboardings o ON o.id=i.offboarding_id
       WHERE i.asset_id=a.id AND i.resolution='not_held' AND o.user_id=a.asset_owner_id
     ) THEN a.asset_owner_id ELSE NULL END AS id
 ) holder ON true
 LEFT JOIN public."user" holder_user ON holder_user.id=holder.id
 LEFT JOIN public.locations location ON location.id=a.location_id`;
