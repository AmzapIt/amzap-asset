// Log การใช้งาน (Settings → Log การใช้งาน): ตาราง activity_events แยกจากข้อมูลจริง
// API บันทึกหลังทำรายการสำเร็จ · เคลียร์ Log ได้โดยไม่กระทบ Asset, Stock, เอกสาร หรือเลขที่
// ห้ามส่งรหัสผ่าน, Product Key หรือค่าลับเข้ามาใน entry
import { query } from "./db.js";

export const LOG_CATEGORIES = {
  document: "เอกสาร",
  asset: "Asset",
  accessory: "Accessories",
  label: "Label",
  employee: "พนักงาน",
  license: "License",
  consumable: "Consumables",
  master: "Master Data",
  account: "บัญชีผู้ใช้",
  login: "เข้าสู่ระบบ",
  settings: "Settings",
  system: "ระบบ",
};
export const LOG_PAGE_SIZE = 100;
export const LOG_EXPORT_LIMIT = 50000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[1-9]\d{0,18}$/;
const validDate = (value) => DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const single = (value) => (typeof value === "string" ? value : "");
const idParam = (value) => {
  const text = value == null ? "" : String(value);
  return ID.test(text) && BigInt(text) <= 9223372036854775807n ? text : null;
};
const textParam = (value, max) => {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
};

export function encodeLogCursor(row) {
  return Buffer.from(JSON.stringify({ time: row.cursor_time, id: String(row.id) })).toString("base64url");
}

export function decodeLogCursor(cursor) {
  if (!cursor) return null;
  try {
    if (cursor.length > 300) return null;
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof value.time !== "string" || !Number.isFinite(Date.parse(value.time))) return null;
    if (!idParam(value.id)) return null;
    return { time: value.time, id: value.id };
  } catch {
    return null;
  }
}

// ค่าที่ไม่ถูกต้องถูกตัดทิ้ง (แสดงทั้งหมด) แทนการ error เพราะมาจาก URL
export function parseLogFilters(params = {}) {
  const category = single(params.cat);
  let from = single(params.from);
  let to = single(params.to);
  if (!validDate(from)) from = "";
  if (!validDate(to)) to = "";
  if (from && to && from > to) [from, to] = [to, from];
  return {
    category: Object.hasOwn(LOG_CATEGORIES, category) ? category : "",
    from,
    to,
    search: single(params.q).trim().slice(0, 100),
    cursor: decodeLogCursor(single(params.cursor)),
  };
}

// ชื่อช่องที่เปลี่ยน (ไม่บันทึกค่า เพื่อไม่ให้ข้อมูลลับหลุดเข้า Log)
const IGNORED_FIELDS = new Set(["updated_at", "created_at", "version", "id"]);
export function changedFields(before = {}, after = {}) {
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return Object.keys(after ?? {})
    .filter((key) => !IGNORED_FIELDS.has(key) && Object.hasOwn(before ?? {}, key) && !same(before[key], after[key]));
}

const PERSON = (u) =>
  `NULLIF(concat_ws(' ',${u}.full_name,CASE WHEN NULLIF(btrim(${u}.nickname),'') IS NOT NULL THEN '('||${u}.nickname||')' END),'')`;

// ชื่อ Asset/พนักงาน/License ฯลฯ ดึงจาก id ตอนบันทึก (snapshot) ผู้เรียกไม่ต้อง query เอง
const INSERT_SQL = `
  INSERT INTO public.activity_events
    (category,action,ref,href,employee_id,employee_name,detail,actor_account_id,actor_name)
  SELECT $1::text, $2::text,
    left(COALESCE($3::text, a.asset_code, lic.name, con.name, acc_item.label), 200),
    left(COALESCE($4::text, CASE WHEN a.id IS NOT NULL THEN '/assets/'||a.id END,
      CASE WHEN u.id IS NOT NULL THEN '/users/'||u.id END), 300),
    u.id, left(COALESCE(${PERSON("u")}, $12::text), 200), $7::text,
    acc.id, left(COALESCE(acc.display_name, acc.username, $13::text), 200)
  FROM (SELECT 1) one
  LEFT JOIN public.assets a ON a.id = $5::bigint
  LEFT JOIN public."user" u ON u.id = $6::bigint
  LEFT JOIN public.app_accounts acc ON acc.id = $8::bigint
  LEFT JOIN public.software_licenses lic ON lic.id = $9::bigint
  LEFT JOIN public.consumable_items con ON con.id = $10::bigint
  LEFT JOIN LATERAL (
    SELECT NULLIF(concat_ws(' ', t.name, s.brand, s.model), '') AS label
    FROM public.accessory_stock_items s JOIN public.accessory_types t ON t.id = s.accessory_type_id
    WHERE s.id = COALESCE($11::bigint, (SELECT e.stock_item_id FROM public.employee_accessories e WHERE e.id = $14::bigint))
  ) acc_item ON true
  WHERE NOT ($15::boolean AND EXISTS (
    SELECT 1 FROM public.activity_events recent
    WHERE recent.category = $1::text AND recent.action = $2::text AND recent.ref IS NOT DISTINCT FROM $3::text
      AND recent.actor_account_id IS NOT DISTINCT FROM $8::bigint
      AND recent.occurred_at > now() - interval '${60} seconds'))`;

export function activityParams(entry) {
  if (!Object.hasOwn(LOG_CATEGORIES, entry?.category)) throw new Error(`Unknown log category: ${entry?.category}`);
  const action = textParam(entry.action, 120);
  if (!action) throw new Error("Log action is required");
  return [
    entry.category, action, textParam(entry.ref, 200), textParam(entry.href, 300),
    idParam(entry.assetId), idParam(entry.employeeId), textParam(entry.detail, 1000),
    idParam(entry.accountId), idParam(entry.licenseId), idParam(entry.consumableId),
    idParam(entry.accessoryStockId), textParam(entry.employeeName, 200), textParam(entry.actorName, 200),
    idParam(entry.accessoryIssueId),
    entry.dedupe === true,
  ];
}

// dedupe: true → ไม่บันทึกซ้ำถ้ารายการเดียวกัน (หมวด/การกระทำ/เลขที่/ผู้ทำ) เพิ่งบันทึกภายใน 60 วินาที
// ใช้กับการเปิด PDF ที่ browser/PDF viewer อาจโหลดซ้ำหลายครั้ง
// บันทึก Log · ไม่ throw: Log ล้มเหลวต้องไม่ทำให้รายการที่สำเร็จแล้วกลายเป็น error
export async function logActivity(entry, db = { query }) {
  try {
    await db.query(INSERT_SQL, activityParams(entry));
    return true;
  } catch (error) {
    console.error("Activity log write failed", error?.message ?? error);
    return false;
  }
}

function whereClause(filters, { withCursor = true } = {}) {
  const conditions = [];
  const values = [];
  const add = (sql, value) => { values.push(value); conditions.push(sql.replace("?", `$${values.length}`)); };
  if (filters.category) add("category = ?", filters.category);
  if (filters.from) add("occurred_at >= (?::date)::timestamp AT TIME ZONE 'Asia/Bangkok'", filters.from);
  if (filters.to) add("occurred_at < ((?::date) + 1)::timestamp AT TIME ZONE 'Asia/Bangkok'", filters.to);
  if (filters.search) {
    add("concat_ws(' ',action,ref,employee_name,detail,actor_name) ILIKE ? ESCAPE '\\'",
      `%${filters.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  if (withCursor && filters.cursor) {
    values.push(filters.cursor.time, filters.cursor.id);
    conditions.push(`(occurred_at, id) < ($${values.length - 1}::timestamptz, $${values.length}::bigint)`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", values };
}

const COLUMNS = `id::text, occurred_at, category, action, ref, href, employee_name, detail, actor_name,
  to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time`;

export async function getActivityLog(filters, db = { query }) {
  const { where, values } = whereClause(filters);
  const rows = (await db.query(`SELECT ${COLUMNS} FROM public.activity_events ${where}
    ORDER BY occurred_at DESC, id DESC LIMIT ${LOG_PAGE_SIZE + 1}`, values)).rows;
  const more = rows.length > LOG_PAGE_SIZE;
  const events = rows.slice(0, LOG_PAGE_SIZE);
  const nextCursor = more ? encodeLogCursor(events.at(-1)) : null;
  for (const event of events) delete event.cursor_time;
  return { events, nextCursor };
}

// Export ใช้ตัวกรองเดียวกับหน้าจอ (ไม่ใช้ cursor) สูงสุด LOG_EXPORT_LIMIT รายการ
export async function listActivityForExport(filters, db = { query }) {
  const { where, values } = whereClause(filters, { withCursor: false });
  return (await db.query(`SELECT id::text, occurred_at, category, action, ref, employee_name, detail, actor_name
    FROM public.activity_events ${where} ORDER BY occurred_at DESC, id DESC LIMIT ${LOG_EXPORT_LIMIT}`, values)).rows;
}

// before = "YYYY-MM-DD" → ลบรายการก่อนวันนั้น (เวลาไทย) · ไม่ระบุ → ลบทั้งหมด
// หลังลบจะบันทึก 1 รายการว่าใครเคลียร์ เมื่อไร กี่รายการ
export async function clearActivityLog({ before = "" } = {}, accountId, db = { query }) {
  if (before && !validDate(before)) throw new Error("Invalid date");
  const result = before
    ? await db.query("DELETE FROM public.activity_events WHERE occurred_at < ($1::date)::timestamp AT TIME ZONE 'Asia/Bangkok'", [before])
    : await db.query("DELETE FROM public.activity_events");
  const removed = result.rowCount ?? 0;
  await logActivity({
    category: "system",
    action: "เคลียร์ Log",
    detail: before ? `ลบรายการก่อนวันที่ ${before} จำนวน ${removed} รายการ` : `ลบทั้งหมด ${removed} รายการ`,
    accountId,
  }, db);
  return removed;
}
