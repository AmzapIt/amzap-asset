import { getItStockLocation } from "./it-stock.js";

// คลัง (locations.is_stock, migration 045): เครื่องสถานะ In Stock อยู่ในคลังใดคลังหนึ่ง
// มอบหมาย/ติดตั้งได้จากทุกคลัง · รับคืนเข้าคลังที่เลือก · คลัง IT เป็นคลังเสมอ
// client = pg client/pool ที่มี query()

export async function getStockLocations(client) {
  return (await client.query(
    `SELECT id::text AS id, name, public.location_label(id) AS label
     FROM public.locations WHERE is_stock AND is_active ORDER BY id`,
  )).rows;
}

export async function isStockLocation(client, locationId) {
  if (locationId == null) return false;
  return (await client.query(
    "SELECT 1 FROM public.locations WHERE id=$1 AND is_stock AND is_active",
    [String(locationId)],
  )).rowCount > 0;
}

// คลังเริ่มต้นของ Asset: คลังของหมวดของประเภทนั้น · ไม่ได้ตั้ง/ปิดใช้งาน → คลัง IT
export async function defaultStockForAsset(client, assetId) {
  const row = (await client.query(
    `SELECT l.id::text AS id, l.name
     FROM public.assets a
     JOIN public.asset_types t ON t.id=a.asset_type_id
     JOIN public.asset_categories c ON c.id=t.category_id
     JOIN public.locations l ON l.id=c.default_stock_location_id AND l.is_stock AND l.is_active
     WHERE a.id=$1`,
    [String(assetId)],
  )).rows[0];
  return row ?? getItStockLocation(client);
}

// เลือกคลังปลายทาง: ระบุมา → ต้องเป็นคลังที่เปิดใช้งาน · ไม่ระบุ → คลังเริ่มต้นของ Asset
export async function resolveStockLocation(client, assetId, requestedId, fail) {
  if (requestedId == null || requestedId === "") return defaultStockForAsset(client, assetId);
  const row = (await client.query(
    "SELECT id::text AS id, name FROM public.locations WHERE id=$1 AND is_stock AND is_active",
    [String(requestedId)],
  )).rows[0];
  if (!row) fail("คลังที่เลือกไม่ถูกต้อง หรือถูกปิดใช้งาน");
  return row;
}
