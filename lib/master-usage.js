// จำนวนรายการที่ใช้ Master Data แต่ละแถว (แสดงก่อนปิดใช้งาน) · ใช้ฝั่ง server เท่านั้น
// ชื่อตาราง/คอลัมน์มาจาก allowlist นี้เท่านั้น ไม่รับจาก client
export const MASTER_USAGE = {
  departments: [
    { label: "คน", sql: 'SELECT department_id AS id, count(*)::int AS n FROM public."user" WHERE department_id IS NOT NULL GROUP BY 1' },
    { label: "Asset", sql: "SELECT owning_department_id AS id, count(*)::int AS n FROM public.assets WHERE owning_department_id IS NOT NULL GROUP BY 1" },
  ],
  locations: [
    { label: "คน", sql: 'SELECT location_id AS id, count(*)::int AS n FROM public."user" WHERE location_id IS NOT NULL GROUP BY 1' },
    { label: "Asset", sql: "SELECT location_id AS id, count(*)::int AS n FROM public.assets WHERE location_id IS NOT NULL GROUP BY 1" },
  ],
  vendors: [
    { label: "Asset", sql: "SELECT vendor_id AS id, count(*)::int AS n FROM public.assets WHERE vendor_id IS NOT NULL GROUP BY 1" },
    { label: "License", sql: "SELECT vendor_id AS id, count(*)::int AS n FROM public.software_licenses WHERE vendor_id IS NOT NULL GROUP BY 1" },
    { label: "Consumables", sql: "SELECT vendor_id AS id, count(*)::int AS n FROM public.consumable_items WHERE vendor_id IS NOT NULL GROUP BY 1" },
  ],
  asset_categories: [
    { label: "ประเภท", sql: "SELECT category_id AS id, count(*)::int AS n FROM public.asset_types GROUP BY 1" },
  ],
  asset_types: [
    { label: "Asset", sql: "SELECT asset_type_id AS id, count(*)::int AS n FROM public.assets GROUP BY 1" },
  ],
  accessory_types: [
    { label: "รายการ Stock", sql: "SELECT accessory_type_id AS id, count(*)::int AS n FROM public.accessory_stock_items GROUP BY 1" },
  ],
};

// แนบ usage: [{label, count}] ให้แต่ละแถว · นับไม่ได้ (ตารางยังไม่มี) ข้ามไป ไม่ทำให้หน้าโหลดไม่ได้
export async function withMasterUsage(kind, rows, db) {
  const sources = MASTER_USAGE[kind] ?? [];
  const counts = await Promise.all(sources.map(async ({ label, sql }) => {
    try {
      const map = new Map((await db.query(sql)).rows.map((row) => [String(row.id), row.n]));
      return { label, map };
    } catch (error) {
      console.error("Master usage count failed", kind, label, error.message);
      return null;
    }
  }));
  return rows.map((row) => ({
    ...row,
    usage: counts.filter(Boolean).map(({ label, map }) => ({ label, count: map.get(String(row.id)) ?? 0 })),
  }));
}

// จำนวนแถวที่เปิดใช้งานของแต่ละ Master สำหรับเมนูด้านซ้าย
export async function masterCounts(db) {
  const kinds = [...Object.keys(MASTER_USAGE), "asset_subtypes"];
  const result = {};
  await Promise.all(kinds.map(async (kind) => {
    try {
      result[kind] = (await db.query(`SELECT count(*)::int AS n FROM public.${kind} WHERE is_active`)).rows[0].n;
    } catch {
      result[kind] = null;
    }
  }));
  return result;
}
