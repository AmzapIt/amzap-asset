import { getDbPool } from "./db.js";
import { isStockLocation, resolveStockLocation } from "./stock-locations.js";
import { ADVANCE_ISSUE_DAYS, latestIssueDate, latestReturnDate } from "./issue-dates.js";

export class AssignmentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const fail = (message, status) => { throw new AssignmentError(message, status); };

function id(value, optional = false) {
  if (optional && (value == null || value === "")) return null;
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) fail("Invalid ID");
  return value;
}

function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) fail("Invalid date");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail("Invalid date");
  return value;
}

function notes(value) {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 10000) fail("Notes must be text, at most 10,000 characters");
  return value.trim() || null;
}

function reason(value, label = "เหตุผลการรับคืน") {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 1000) {
    fail(`กรุณาระบุ${label} (ไม่เกิน 1,000 ตัวอักษร)`);
  }
  return value.trim();
}

async function logCustodyChange(client, assetId, accountId, action, before, after) {
  await client.query(
    `INSERT INTO public.asset_audit_logs
      (asset_id,record_id,table_name,action,old_values,new_values,changed_by_account_id)
     VALUES ($1,$1,'assets',$2,$3::jsonb,$4::jsonb,$5)`,
    [assetId, action, JSON.stringify(before), JSON.stringify(after), accountId],
  );
}

// Asset code and registered site never change during a physical hand-off.
// Employee-to-employee transfer requires two transactions: return, then issue.
function parseAssignment(assetId, body, accountId) {
  id(assetId);
  id(accountId);
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Invalid request");
  const { action } = body;
  if (!["assign", "return", "ready"].includes(action)) fail("กรุณารับคืนเข้าคลัง IT ก่อนมอบหมายให้พนักงานคนใหม่");

  const eventDate = date(body.date);
  // shared = Asset ส่วนกลาง: ไม่มีพนักงานผู้ถือ ต้องระบุสถานที่ (ห้อง) · แผนกที่ดูแลไม่บังคับ
  const shared = action === "assign" && body.target === "shared";
  if (action === "assign" && body.target != null && !["employee", "shared"].includes(body.target)) fail("ประเภทการมอบไม่ถูกต้อง");
  const assignedTo = action === "assign" && !shared ? id(body.assignedTo) : null;
  const locationId = action === "assign" ? id(body.locationId) : null;
  const sharedDepartmentId = shared ? id(body.departmentId, true) : null;
  const expected = id(body.expectedAssignmentId, true);
  const assignmentNotes = action === "assign" ? notes(body.assignmentNotes) : null;
  const returnReason = action === "return" ? reason(body.returnReason) : null;
  const readyReason = action === "ready" ? reason(body.readyReason, "ผลการซ่อม") : null;
  const returnCondition = action === "return" ? body.returnCondition : null;
  // คลังที่รับคืนเข้า · ไม่ระบุ = คลังเริ่มต้นของหมวด (หรือคลัง IT)
  const returnLocationId = action === "return" ? id(body.returnLocationId, true) : null;
  if (action === "return" && !["ready", "repair"].includes(returnCondition)) fail("กรุณาระบุสภาพเครื่องที่รับคืน");
  return { action, eventDate, shared, assignedTo, locationId, sharedDepartmentId, expected, assignmentNotes, returnReason, readyReason, returnCondition, returnLocationId, returnedByUserId: body.returnedByUserId };
}

// ทำ assign / return / ready หนึ่งชิ้น · client ต้องอยู่ใน transaction แล้ว ผู้เรียก COMMIT / ROLLBACK เอง
async function applyAssignment(client, assetId, input, accountId) {
  const { action, eventDate, shared, assignedTo, locationId, sharedDepartmentId, expected, assignmentNotes, returnReason, readyReason, returnCondition, returnLocationId, returnedByUserId } = input;
  const asset = (await client.query(
    "SELECT id,status,location_id,asset_owner_id FROM public.assets WHERE id=$1 FOR UPDATE",
    [assetId],
  )).rows[0];
  if (!asset) fail("Asset not found", 404);
  const current = (await client.query(
    "SELECT *,assigned_date::text AS assigned_date FROM public.asset_assignments WHERE asset_id=$1 AND returned_date IS NULL FOR UPDATE",
    [assetId],
  )).rows[0];
  if ((current?.id == null ? null : String(current.id)) !== expected) fail("Assignment changed. Refresh and try again.", 409);

  const today = (await client.query(
    "SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date::text AS today",
  )).rows[0].today;
  // มอบล่วงหน้าได้ไม่เกิน ADVANCE_ISSUE_DAYS วัน · คืนห้ามวันอนาคต ยกเว้นคืนในวันรับมอบที่ยังมาไม่ถึง
  if (action === "assign" && eventDate > latestIssueDate(today)) fail(`วันที่รับมอบล่วงหน้าได้ไม่เกิน ${ADVANCE_ISSUE_DAYS} วัน`);
  if (action !== "assign" && eventDate > latestReturnDate(today, current?.assigned_date)) fail("Future assignments/returns are not supported");
  if (current && eventDate < current.assigned_date) fail("Return date cannot precede assignment date");
  const latest = (await client.query(
    "SELECT max(returned_date)::text AS date FROM public.asset_assignments WHERE asset_id=$1",
    [assetId],
  )).rows[0].date;
  if (latest && eventDate < latest) fail("Date cannot precede previous return");
  const latestReceipt = (await client.query(
    "SELECT max(receipt_date)::text AS date FROM public.asset_stock_receipts WHERE asset_id=$1",
    [assetId],
  )).rows[0].date;
  if (latestReceipt && eventDate < latestReceipt) fail("Date cannot precede previous IT stock receipt");

  const inStockRoom = await isStockLocation(client, asset.location_id);
  const before = {
    status: asset.status,
    location_id: asset.location_id,
    asset_owner_id: asset.asset_owner_id,
  };
  if (action === "ready") {
    if (current || asset.status !== "Repair" || !inStockRoom) {
      fail("เครื่องต้องอยู่สถานะ Repair ในคลัง และไม่มีผู้ครอบครองก่อนบันทึกว่าพร้อมเบิก", 409);
    }
    await client.query(
      "UPDATE public.assets SET status='In Stock',asset_owner_id=NULL WHERE id=$1",
      [assetId],
    );
    await logCustodyChange(client, assetId, accountId, "REPAIR_READY", before, {
      status: "In Stock", location_id: asset.location_id, asset_owner_id: null,
      repair_result: readyReason, date: eventDate,
    });
    return null;
  }
  if (action === "assign") {
    if (current) fail("Asset is already assigned", 409);
    if (asset.status !== "In Stock" || !inStockRoom) {
      fail("ต้องรับ Asset เข้าคลังและมีสถานะ In Stock ก่อนมอบหมาย", 409);
    }
    if (await isStockLocation(client, locationId)) fail(shared ? "เลือกสถานที่ติดตั้ง ไม่ใช่คลัง" : "เลือก Location ปลายทางของพนักงาน ไม่ใช่คลัง");
    let departmentId = sharedDepartmentId;
    if (!shared) {
      const user = (await client.query(
        'SELECT id,department_id FROM public."user" WHERE id=$1 AND is_active=true FOR SHARE',
        [assignedTo],
      )).rows[0];
      if (!user) fail("Assignee must be an active employee");
      departmentId = user.department_id;
    } else if (departmentId && !(await client.query(
      "SELECT id FROM public.departments WHERE id=$1 AND is_active FOR SHARE",
      [departmentId],
    )).rowCount) fail("ไม่พบแผนกที่ดูแล หรือแผนกถูกปิดใช้งาน");
    if (!(await client.query(
      "SELECT id FROM public.locations WHERE id=$1 AND is_active FOR SHARE",
      [locationId],
    )).rowCount) fail("Location not found");
    const assignment = (await client.query(
      "INSERT INTO public.asset_assignments(asset_id,assigned_to,department_id,location_id,assigned_date,assignment_notes,assignment_type) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [assetId, assignedTo, departmentId, locationId, eventDate, assignmentNotes, shared ? "shared" : "employee"],
    )).rows[0];
    await client.query(
      "UPDATE public.assets SET status='In Use',location_id=$2,asset_owner_id=$3 WHERE id=$1",
      [assetId, locationId, assignedTo],
    );
    await logCustodyChange(client, assetId, accountId, "ISSUE", before, {
      status: "In Use", location_id: locationId, asset_owner_id: assignedTo,
      assignment_id: assignment.id, date: eventDate,
      ...(shared ? { assignment_type: "shared", department_id: departmentId } : {}),
    });
    return assignment;
  }

  // Legacy In Use records have no Assignment. Never guess the returner from Asset Owner.
  if (!current && asset.status !== "In Use") fail("Asset has no current assignment to return", 409);
  // Asset ส่วนกลางไม่มีผู้ส่งคืนที่เป็นพนักงาน
  const returnedBy = current ? (current.assigned_to == null ? null : String(current.assigned_to)) : id(returnedByUserId);
  if (!current && !(await client.query(
    'SELECT id FROM public."user" WHERE id=$1 FOR SHARE',
    [returnedBy],
  )).rowCount) fail("ไม่พบพนักงานผู้ส่งคืน");
  const stock = await resolveStockLocation(client, assetId, returnLocationId, fail);
  if (current) {
    await client.query(
      "UPDATE public.asset_assignments SET returned_date=$1,return_notes=$2 WHERE id=$3",
      [eventDate, returnReason, current.id],
    );
  }
  await client.query(
    "UPDATE public.assets SET status=$2,location_id=$3,asset_owner_id=NULL WHERE id=$1",
    [assetId, returnCondition === "ready" ? "In Stock" : "Repair", stock.id],
  );
  await client.query(
    `INSERT INTO public.asset_stock_receipts
     (asset_id,receipt_type,receipt_date,from_assignment_id,returned_by_user_id,asset_condition,reason,received_by_account_id,stock_location_id)
     VALUES ($1,'return',$2,$3,$4,$5,$6,$7,$8)`,
    [assetId, eventDate, current?.id ?? null, returnedBy, returnCondition, returnReason, accountId, stock.id],
  );
  await logCustodyChange(client, assetId, accountId, "RETURN", before, {
    status: returnCondition === "ready" ? "In Stock" : "Repair",
    location_id: stock.id, asset_owner_id: null,
    returned_by_user_id: returnedBy, reason: returnReason, date: eventDate,
  });
  return { returned_by_user_id: returnedBy, shared: current?.assignment_type === "shared", stock_name: stock.name };
}

export async function changeAssignment(assetId, body, accountId, pool = getDbPool()) {
  const input = parseAssignment(assetId, body, accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await applyAssignment(client, assetId, input, accountId);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// จ่ายของ (หน้า /issue): มอบหลายชิ้นให้พนักงานคนเดียวหรือติดตั้งส่วนกลางที่เดียวกัน
// ทุกชิ้นอยู่ใน transaction เดียว ชิ้นใดไม่ผ่าน = ไม่บันทึกเลย
// ให้พนักงานจำกัด 7 ชิ้น = ใบรับมอบ 1 ใบ
export const MAX_ISSUE_EMPLOYEE = 7;
export const MAX_ISSUE_SHARED = 50;

export async function issueAssets(body, accountId, pool = getDbPool()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Invalid request");
  const target = body.target === "shared" ? "shared" : body.target === "employee" ? "employee" : fail("กรุณาเลือกว่าจ่ายให้พนักงานหรือส่วนกลาง");
  const max = target === "shared" ? MAX_ISSUE_SHARED : MAX_ISSUE_EMPLOYEE;
  if (!Array.isArray(body.assetIds) || !body.assetIds.length) fail("กรุณาเลือก Asset อย่างน้อย 1 ชิ้น");
  if (body.assetIds.length > max) fail(target === "shared" ? `จ่ายส่วนกลางได้ครั้งละไม่เกิน ${max} ชิ้น` : `จ่ายให้พนักงานได้ครั้งละไม่เกิน ${max} ชิ้น (ใบรับมอบ 1 ใบ)`);
  const assetIds = body.assetIds.map((value) => id(value));
  if (new Set(assetIds).size !== assetIds.length) fail("เลือก Asset ซ้ำกัน");
  const request = {
    action: "assign", target, date: body.date, assignedTo: body.assignedTo, locationId: body.locationId,
    departmentId: body.departmentId, assignmentNotes: body.assignmentNotes, expectedAssignmentId: null,
  };
  const entries = assetIds.map((assetId) => [assetId, parseAssignment(assetId, request, accountId)]);
  const results = await applyBatch(entries, accountId, pool);
  return {
    target,
    assignments: results.map(({ asset_id, asset_code, result }) => ({ asset_id, asset_code, assignment_id: String(result.id) })),
  };
}

// ทำหลายชิ้นใน transaction เดียว · entries = [[assetId, parsedInput]] · คืนผลตามลำดับเดิม
// error ของชิ้นใดจะขึ้นต้นด้วยรหัส Asset ชิ้นนั้น
async function applyBatch(entries, accountId, pool) {
  const assetIds = entries.map(([assetId]) => assetId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const codes = new Map((await client.query(
      "SELECT id::text AS id, asset_code FROM public.assets WHERE id = ANY($1::bigint[])",
      [assetIds],
    )).rows.map((row) => [row.id, row.asset_code]));
    if (codes.size !== assetIds.length) fail("บาง Asset ไม่พบในระบบ กรุณาโหลดหน้าใหม่", 404);
    // ล็อกตามลำดับ id เพื่อไม่ให้สองคำขอรอกันเอง
    const order = [...entries].sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? -1 : 1));
    const results = new Map();
    for (const [assetId, input] of order) {
      try {
        results.set(assetId, await applyAssignment(client, assetId, input, accountId));
      } catch (error) {
        if (error instanceof AssignmentError) throw new AssignmentError(`${codes.get(assetId)}: ${error.message}`, error.status);
        throw error;
      }
    }
    await client.query("COMMIT");
    return assetIds.map((assetId) => ({ asset_id: assetId, asset_code: codes.get(assetId), result: results.get(assetId) }));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// รับคืน (หน้า /return): คืนหลายชิ้นพร้อมกัน แต่ละชิ้นเลือกสภาพและคลังเองได้
// items: [{ assetId, assignmentId (null = ข้อมูลเก่าไม่มี Assignment), condition: ready|repair, stockLocationId }]
// returnedByUserId ใช้เฉพาะชิ้นข้อมูลเก่าที่ไม่มี Assignment (ต้องระบุผู้คืนจริง)
export const MAX_RETURN = 50;

export async function returnAssets(body, accountId, pool = getDbPool()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Invalid request");
  if (!Array.isArray(body.items) || !body.items.length) fail("กรุณาเลือกของที่รับคืนอย่างน้อย 1 ชิ้น");
  if (body.items.length > MAX_RETURN) fail(`รับคืนได้ครั้งละไม่เกิน ${MAX_RETURN} ชิ้น`);
  const entries = body.items.map((item) => {
    if (!item || typeof item !== "object") fail("Invalid request");
    const assetId = id(item.assetId);
    return [assetId, parseAssignment(assetId, {
      action: "return", date: body.date, returnReason: body.reason, returnCondition: item.condition,
      returnLocationId: item.stockLocationId ?? null, expectedAssignmentId: item.assignmentId ?? null,
      returnedByUserId: body.returnedByUserId,
    }, accountId)];
  });
  if (new Set(entries.map(([assetId]) => assetId)).size !== entries.length) fail("เลือก Asset ซ้ำกัน");
  const results = await applyBatch(entries, accountId, pool);
  return {
    items: results.map(({ asset_id, asset_code, result }, index) => ({
      asset_id, asset_code, condition: entries[index][1].returnCondition,
      stock_name: result.stock_name, shared: result.shared, returned_by_user_id: result.returned_by_user_id,
    })),
  };
}
