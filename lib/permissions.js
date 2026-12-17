// =========================================================
// สิทธิ์การใช้งาน (Permission) แยกตามงาน
//
// - รายการสิทธิ์กำหนดในโค้ด (API แต่ละตัวอ้างชื่อสิทธิ์จากที่นี่)
// - Role ไหนได้สิทธิ์อะไร เก็บในตาราง roles / role_permissions (migration 047)
// - Admin ได้ทุกสิทธิ์เสมอ ตัดออกไม่ได้ (กันล็อกตัวเองออกจากระบบ)
// - ถ้าฐานข้อมูลยังไม่มีตาราง ใช้ DEFAULT_ROLE_PERMISSIONS ซึ่งเท่ากับสิทธิ์เดิมก่อนมีระบบนี้
// =========================================================

export const ADMIN_ROLE = "Admin";

// [key, กลุ่ม, คำอธิบาย, ค่าเริ่มต้น: IT Staff, Read-only]
const CATALOG = [
  ["asset.view", "Asset", "ดู Asset คลัง รูป และประวัติ", true, true],
  ["asset.receive", "Asset", "รับของเข้า (เพิ่ม Asset ใหม่)", true, false],
  ["asset.edit", "Asset", "แก้ไข Asset ย้ายที่ แนบรูป และสเปกเครื่อง", true, false],
  ["asset.dispose", "Asset", "ตัดจำหน่าย (Status Disposed)", true, false],
  ["asset.delete", "Asset", "ลบ Asset", false, false],
  ["asset.issue", "จ่าย / คืน", "จ่ายของ", true, false],
  ["asset.return", "จ่าย / คืน", "รับคืน", true, false],
  ["accessory.view", "Accessories / License", "ดู Accessories และ Consumables", true, true],
  ["accessory.manage", "Accessories / License", "รับเข้า จ่าย คืน โอน ตัดออก Accessories และ Consumables", true, false],
  ["license.view", "Accessories / License", "ดู License", true, true],
  ["license.manage", "Accessories / License", "เพิ่ม แก้ไข และผูก License", true, false],
  ["license.key", "Accessories / License", "ดู Product Key ราคา และหมายเหตุของ License", true, false],
  ["employee.view", "พนักงาน", "ดูพนักงานและของที่ถืออยู่", true, true],
  ["employee.create", "พนักงาน", "เพิ่มพนักงาน", false, false],
  ["employee.edit", "พนักงาน", "แก้ไขและปิดใช้งานพนักงาน", false, false],
  ["employee.delete", "พนักงาน", "ลบพนักงาน", false, false],
  ["offboarding.manage", "พนักงาน", "เริ่มและปิดเคสลาออก", false, false],
  ["offboarding.process", "พนักงาน", "ติ๊กรายการคืนของคนลาออก และออกใบคืนทรัพย์สิน", true, false],
  ["label.print", "ตรวจสอบ", "พิมพ์และติดสติ๊กเกอร์", true, false],
  ["count.view", "ตรวจสอบ", "ดูรอบตรวจนับ", true, true],
  ["count.manage", "ตรวจสอบ", "สร้างรอบและบันทึกตรวจนับ", true, false],
  ["verification.view", "ตรวจสอบ", "ดูใบตรวจยืนยัน", true, true],
  ["verification.manage", "ตรวจสอบ", "ออกใบและบันทึกผลตรวจยืนยัน", true, false],
  ["requisition.manage", "เอกสาร / รายงาน", "ใบขอเบิก (เก่า): สร้าง แก้ไข และจ่ายตามใบ", true, false],
  ["report.export", "เอกสาร / รายงาน", "Export และพิมพ์เอกสาร (ใบรับมอบ PDF Excel)", true, true],
  ["master.manage", "ระบบ", "แก้ Master Data", true, false],
  ["settings.manage", "ระบบ", "ตั้งค่าระบบ (ประเภทย่อย เอกสาร รูป สคริปต์ตรวจเครื่อง)", false, false],
  ["log.view", "ระบบ", "ดูและล้าง Log", false, false],
  ["account.manage", "ระบบ", "จัดการบัญชีผู้ใช้และสิทธิ์ (Admin เท่านั้น)", false, false],
];

export const PERMISSIONS = Object.freeze(Object.fromEntries(
  CATALOG.map(([key, group, label]) => [key, Object.freeze({ key, group, label })]),
));

export const PERMISSION_KEYS = Object.freeze(CATALOG.map(([key]) => key));

// สิทธิ์ที่ให้ได้เฉพาะ Admin (หน้าตั้งค่าจะไม่ให้ติ๊กให้ role อื่น)
export const ADMIN_ONLY_PERMISSIONS = Object.freeze(["account.manage"]);

export const DEFAULT_ROLE_PERMISSIONS = Object.freeze({
  "IT Staff": Object.freeze(CATALOG.filter((row) => row[3]).map(([key]) => key)),
  "Read-only": Object.freeze(CATALOG.filter((row) => row[4]).map(([key]) => key)),
});

export function isPermission(key) {
  return Object.hasOwn(PERMISSIONS, key);
}

// granted: รายการสิทธิ์จากฐานข้อมูล หรือ null = ยังไม่มีตาราง (ใช้ค่าเริ่มต้น)
export function resolvePermissions(role, granted = null) {
  if (role === ADMIN_ROLE) return new Set(PERMISSION_KEYS);
  const source = granted ?? DEFAULT_ROLE_PERMISSIONS[role] ?? [];
  return new Set(source.filter((key) => isPermission(key) && !ADMIN_ONLY_PERMISSIONS.includes(key)));
}

export function hasPermission(permissions, key) {
  if (!isPermission(key)) throw new Error(`Unknown permission: ${key}`);
  return Boolean(permissions?.has(key));
}

// โหลดบัญชีพร้อมสิทธิ์ (null = ไม่พบบัญชี)
export async function loadAccountPermissions(db, accountId) {
  try {
    const result = await db.query(
      `SELECT a.id::text, a.role, a.is_active, a.must_change_password,
              (r.id IS NOT NULL) AS role_found,
              COALESCE(array_agg(rp.permission) FILTER (WHERE rp.permission IS NOT NULL), '{}') AS granted
       FROM public.app_accounts a
       LEFT JOIN public.roles r ON r.name = a.role
       LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
       WHERE a.id = $1
       GROUP BY a.id, r.id`,
      [accountId],
    );
    const row = result.rows[0];
    if (!row) return null;
    // role ที่ไม่มีในตาราง roles → ไม่มีสิทธิ์ (ยกเว้น Admin)
    return withPermissions(row, row.role_found ? row.granted : []);
  } catch (error) {
    if (error.code !== "42P01") throw error;
    // ยังไม่ได้รัน migration 047: ใช้สิทธิ์เดิมตาม role
    const result = await db.query(
      "SELECT id::text, role, is_active, must_change_password FROM public.app_accounts WHERE id = $1",
      [accountId],
    );
    return result.rows[0] ? withPermissions(result.rows[0], null) : null;
  }
}

function withPermissions(row, granted) {
  const permissions = resolvePermissions(row.role, granted);
  return {
    id: row.id,
    role: row.role,
    is_active: row.is_active,
    must_change_password: row.must_change_password,
    permissions,
    can: (key) => hasPermission(permissions, key),
  };
}
