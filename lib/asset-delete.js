// ลบ Asset (Admin): ลบได้ทุกเครื่องที่ไม่มีคนถืออยู่ ก่อนลบเก็บสำเนาข้อมูลเครื่อง
// และประวัติทั้งหมดไว้ใน deleted_assets.snapshot แล้วลบทุกอย่างใน transaction เดียว

export const DELETE_BLOCKERS = {
  open_assignment: "มีคนถืออยู่ ต้องรับคืนเข้าคลังก่อน",
  in_use: "สถานะ In Use ต้องรับคืนเข้าคลังก่อน",
};

const BLOCKER_SQL = `
  SELECT
    (SELECT COUNT(*)::int FROM public.asset_assignments x WHERE x.asset_id=a.id AND x.returned_date IS NULL) AS open_assignment,
    (a.status='In Use')::int AS in_use
  FROM public.assets a WHERE a.id=$1`;

// ตารางที่มี asset_id ชี้มาที่เครื่อง (ชื่อตารางคงที่ ไม่รับจากผู้ใช้)
const RELATED_TABLES = [
  "asset_technical", "asset_security", "asset_assignments", "asset_movements",
  "asset_stock_receipts", "asset_audit_logs", "asset_maintenance", "asset_documents",
  "asset_label_prints", "asset_count_items", "employee_offboarding_items",
  "employee_offboarding_item_progress", "license_seat_assignments",
];

const ONE_ROW_TABLES = new Set(["asset_technical", "asset_security"]);

export function deleteBlockers(counts) {
  return Object.entries(DELETE_BLOCKERS)
    .filter(([key]) => Number(counts?.[key]) > 0)
    .map(([key, label]) => ({ key, label }));
}

// null = ไม่พบ Asset
export async function getAssetDeleteBlockers(db, assetId) {
  const result = await db.query(BLOCKER_SQL, [assetId]);
  return result.rows[0] ? deleteBlockers(result.rows[0]) : null;
}

export class AssetDeleteError extends Error {
  constructor(message, status, blockers = []) {
    super(message);
    this.status = status;
    this.blockers = blockers;
  }
}

export function parseDeleteRequest(body, asset) {
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason) throw new AssetDeleteError("กรุณาระบุเหตุผลที่ลบ", 400);
  if (reason.length > 500) throw new AssetDeleteError("เหตุผลยาวเกิน 500 ตัวอักษร", 400);
  if (String(body?.confirmCode ?? "").trim() !== asset.asset_code) {
    throw new AssetDeleteError("รหัส Asset ที่พิมพ์ยืนยันไม่ตรง", 400);
  }
  return reason;
}

async function rows(client, sql, values) {
  return (await client.query(sql, values)).rows;
}

export async function buildSnapshot(client, assetId) {
  const [asset] = await rows(client, "SELECT to_jsonb(a) AS row FROM public.assets a WHERE a.id=$1", [assetId]);
  const snapshot = { asset: asset.row };
  for (const table of RELATED_TABLES) {
    // asset_technical / asset_security ใช้ asset_id เป็น key (ไม่มีคอลัมน์ id)
    const order = ONE_ROW_TABLES.has(table) ? "" : " ORDER BY t.id";
    snapshot[table] = (await rows(client, `SELECT to_jsonb(t) AS row FROM public.${table} t WHERE t.asset_id=$1${order}`, [assetId]))
      .map((r) => r.row);
  }
  snapshot.asset_count_events = (await rows(client,
    `SELECT to_jsonb(e) AS row FROM public.asset_count_events e
     WHERE e.item_id IN (SELECT id FROM public.asset_count_items WHERE asset_id=$1) ORDER BY e.id`, [assetId])).map((r) => r.row);
  snapshot.license_events = (await rows(client,
    `SELECT to_jsonb(e) AS row FROM public.license_events e
     WHERE e.assignment_id IN (SELECT id FROM public.license_seat_assignments WHERE asset_id=$1) ORDER BY e.id`, [assetId])).map((r) => r.row);
  // เอกสารที่ออกไปแล้วไม่ถูกลบ (เก็บรหัสไว้เป็นข้อความในเอกสารเอง) บันทึกไว้แค่ว่าอ้างถึงฉบับไหน
  snapshot.issued_documents = await rows(client,
    "SELECT id::text, doc_type, document_no, issued_at FROM public.issued_documents WHERE $1::bigint = ANY(asset_ids) ORDER BY id", [assetId]);
  return snapshot;
}

// ลบข้อมูลลูกก่อน (บางตาราง RESTRICT) แล้วลบ Asset
// employee_offboarding_item_progress เป็น view (คำนวณจาก employee_offboarding_items) จึงไม่ต้องลบเอง
// asset_label_prints ถูกตั้ง asset_id เป็น NULL เอง ประวัติการพิมพ์ยังอยู่พร้อม asset_code
export const DELETE_STEPS = [
  "DELETE FROM public.asset_count_events WHERE item_id IN (SELECT id FROM public.asset_count_items WHERE asset_id=$1)",
  "DELETE FROM public.license_events WHERE assignment_id IN (SELECT id FROM public.license_seat_assignments WHERE asset_id=$1)",
  `DELETE FROM public.employee_offboarding_items WHERE asset_id=$1
     OR assignment_id IN (SELECT id FROM public.asset_assignments WHERE asset_id=$1)`,
  "DELETE FROM public.asset_count_items WHERE asset_id=$1",
  "DELETE FROM public.license_seat_assignments WHERE asset_id=$1",
  "DELETE FROM public.asset_stock_receipts WHERE asset_id=$1",
  "DELETE FROM public.asset_assignments WHERE asset_id=$1",
  "DELETE FROM public.asset_audit_logs WHERE asset_id=$1",
  "DELETE FROM public.asset_maintenance WHERE asset_id=$1",
  "DELETE FROM public.asset_documents WHERE asset_id=$1",
  "DELETE FROM public.assets WHERE id=$1",
];

export async function deleteAsset(pool, assetId, body, accountId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT id, asset_code, asset_name, serial_number FROM public.assets WHERE id=$1 FOR UPDATE",
      [assetId],
    );
    const asset = found.rows[0];
    if (!asset) throw new AssetDeleteError("ไม่พบ Asset", 404);
    const reason = parseDeleteRequest(body, asset);
    const blockers = await getAssetDeleteBlockers(client, assetId);
    if (blockers.length) throw new AssetDeleteError("ลบไม่ได้ เพราะเครื่องนี้มีคนถืออยู่ ให้รับคืนเข้าคลังก่อน", 409, blockers);

    const snapshot = await buildSnapshot(client, assetId);
    const archived = await client.query(
      `INSERT INTO public.deleted_assets (asset_id, asset_code, asset_name, serial_number, reason, snapshot, deleted_by_account_id)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING id::text`,
      [asset.id, asset.asset_code, asset.asset_name, asset.serial_number, reason, JSON.stringify(snapshot), accountId ?? null],
    );
    for (const sql of DELETE_STEPS) await client.query(sql, [assetId]);
    await client.query("COMMIT");
    return { ...asset, reason, archiveId: archived.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23503") {
      throw new AssetDeleteError("ลบไม่ได้ เพราะยังมีข้อมูลอื่นอ้างถึงเครื่องนี้ (ไม่มีอะไรถูกลบ)", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}
