import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getDbPool, query } from './db.js';
import { AssetWorkflowError, assetHolderJoins, workflowId } from './asset-scan.js';
import { nextDocumentNumber, requisitionNumber } from './document-numbers.js';

const fail = (message, status = 400) => { throw new AssetWorkflowError(message, status); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isAccessory = (item) => item?.category === 'accessory';
function text(value, max, required = true) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    fail(`กรุณากรอกข้อมูลให้ครบ และไม่เกิน ${max} ตัวอักษร`);
  }
  return value.trim();
}

export function parseRequisition(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('ข้อมูลคำขอไม่ถูกต้อง');
  if (typeof body.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) fail('หมายเลขคำขอไม่ถูกต้อง');
  const userId = workflowId(body.userId);
  const requestedDate = text(body.requestedDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate) || requestedDate < '1900-01-01' ||
      !Number.isFinite(Date.parse(`${requestedDate}T00:00:00Z`)) ||
      new Date(`${requestedDate}T00:00:00Z`).toISOString().slice(0, 10) !== requestedDate) fail('วันที่ขอไม่ถูกต้อง');
  if (!['additional', 'replacement'].includes(body.kind)) fail('กรุณาเลือกขอเพิ่มหรือเปลี่ยนทดแทน');
  const reason = text(body.reason, 2000);
  const itStaffName = text(body.itStaffName, 200);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 20) fail('ระบุอุปกรณ์ 1–20 รายการ');
  const items = body.items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail('รายการอุปกรณ์ไม่ถูกต้อง');
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) fail('จำนวนต้องเป็นเลขจำนวนเต็ม 1–999');
    if (item.category === 'accessory') {
      // Accessory ไม่มีรหัสรายชิ้น: ขอเพิ่มระบุประเภท · เปลี่ยนทดแทนระบุรายการที่พนักงานถืออยู่ (ได้ของใหม่ประเภทเดียวกัน)
      const key = item.key == null || item.key === '' ? null
        : typeof item.key === 'string' && UUID.test(item.key) ? item.key.toLowerCase() : fail('รายการอุปกรณ์ไม่ถูกต้อง');
      const replacement = body.kind === 'replacement';
      return { category: 'accessory', key, name: text(item.name ?? '', 200, false), quantity: item.quantity,
        accessoryTypeId: replacement ? null : workflowId(item.accessoryTypeId),
        returnedAccessoryId: replacement ? workflowId(item.returnedAccessoryId) : null,
        details: text(item.details, 500, false) };
    }
    if (item.category != null && item.category !== 'asset') fail('รายการอุปกรณ์ไม่ถูกต้อง');
    if (body.kind === 'replacement' && item.quantity !== 1) fail('รายการเปลี่ยนทดแทน / คืนต้องระบุ Asset ต่อรายการ จำนวน 1 เครื่อง');
    const returnedAssetId = body.kind === 'replacement' ? workflowId(item.returnedAssetId) : null;
    const replacementAssetId = body.kind === 'replacement' ? workflowId(item.replacementAssetId) : null;
    return { name: text(item.name, 200), quantity: item.quantity,
      returnedAssetId, replacementAssetId,
      details: text(item.details, 500, false) };
  });
  const assetItems = items.filter((item) => !isAccessory(item));
  const accessoryItems = items.filter(isAccessory);
  if (body.kind === 'replacement') {
    for (const field of ['returnedAssetId', 'replacementAssetId']) {
      if (new Set(assetItems.map((item) => item[field])).size !== assetItems.length) fail('ห้ามเลือก Asset ซ้ำในหลายรายการ');
    }
    if (assetItems.some((item) => item.returnedAssetId === item.replacementAssetId)) fail('Asset ที่คืนและ Asset ทดแทนต้องเป็นคนละรายการ');
    if (new Set(accessoryItems.map((item) => item.returnedAccessoryId)).size !== accessoryItems.length) fail('ห้ามเลือก Accessory ที่คืนซ้ำในหลายรายการ');
  }
  const keys = accessoryItems.map((item) => item.key).filter(Boolean);
  if (new Set(keys).size !== keys.length) fail('รายการอุปกรณ์ไม่ถูกต้อง');
  return { requestId: body.requestId.toLowerCase(), userId, requestedDate, kind: body.kind, reason, itStaffName, items };
}

// frozen: key → รายการ Accessory ที่จ่ายแล้ว (เก็บตามเดิม ไม่ตรวจซ้ำกับของที่ถืออยู่ตอนนี้)
async function snapshotItems(client, input, previousItems = [], frozen = new Map()) {
  const accessories = await snapshotAccessories(client, input, previousItems, frozen);
  const assets = await snapshotAssets(client, { ...input, items: input.items.filter((item) => !isAccessory(item)) }, previousItems);
  let assetIndex = 0;
  let accessoryIndex = 0;
  return input.items.map((item) => isAccessory(item) ? accessories[accessoryIndex++] : assets[assetIndex++]);
}

async function snapshotAccessories(client, input, previousItems, frozen) {
  const items = input.items.filter(isAccessory);
  if (!items.length) return [];
  const pending = items.filter((item) => !frozen.has(item.key));
  const typeIds = [...new Set(pending.map((item) => item.accessoryTypeId).filter(Boolean))];
  const heldIds = [...new Set(pending.map((item) => item.returnedAccessoryId).filter(Boolean))];
  const types = new Map(typeIds.length ? (await client.query(`SELECT id::text,name FROM public.accessory_types
    WHERE id=ANY($1::bigint[]) AND is_active ORDER BY id FOR SHARE`, [typeIds])).rows.map((row) => [row.id, row]) : []);
  if (typeIds.some((typeId) => !types.has(typeId))) fail('ประเภท Accessory ที่เลือกไม่มีในระบบหรือปิดใช้งานแล้ว กรุณาเลือกใหม่', 409);
  const held = new Map(heldIds.length ? (await client.query(`SELECT ea.id::text,ea.user_id::text,ea.accessory_type_id::text,
      t.name AS type_name,ea.brand,ea.model,ea.serial_number,
      CASE WHEN ea.returned_date IS NULL THEN ea.quantity-ea.returned_quantity-ea.transferred_quantity-ea.disposed_quantity ELSE 0 END AS remaining
    FROM public.employee_accessories ea JOIN public.accessory_types t ON t.id=ea.accessory_type_id
    WHERE ea.id=ANY($1::bigint[]) ORDER BY ea.id FOR SHARE OF ea`, [heldIds])).rows.map((row) => [row.id, row]) : []);
  const previousKeys = new Set(previousItems.filter(isAccessory).map((item) => item.key));
  return items.map((item) => {
    if (frozen.has(item.key)) return frozen.get(item.key);
    // คีย์ต้องมาจากรายการเดิมของใบนี้เท่านั้น รายการใหม่ได้คีย์ใหม่จาก server
    const key = item.key && previousKeys.has(item.key) ? item.key : randomUUID();
    if (item.accessoryTypeId) {
      return { ...item, key, name: types.get(item.accessoryTypeId).name, returnedAccessoryLabel: '' };
    }
    const row = held.get(item.returnedAccessoryId);
    if (!row || row.user_id !== input.userId || Number(row.remaining) < item.quantity) {
      fail('Accessory ที่เลือกคืนไม่ได้อยู่กับพนักงาน หรือจำนวนมากกว่าที่ถืออยู่ กรุณาเลือกใหม่', 409);
    }
    return { ...item, key, accessoryTypeId: row.accessory_type_id, name: row.type_name,
      returnedAccessoryLabel: [row.type_name, row.brand, row.model, row.serial_number && `S/N ${row.serial_number}`].filter(Boolean).join(' ') };
  });
}

async function snapshotAssets(client, input, previousItems = []) {
  if (input.kind !== 'replacement') {
    return input.items.map((item) => ({ ...item, returnedAssetCode: '', replacementAssetCode: '' }));
  }
  const replacementCodes = new Map();
  const returnedCodes = new Map();
  for (const previous of previousItems) {
    if (previous.replacementAssetId && previous.replacementAssetCode) replacementCodes.set(previous.replacementAssetId, previous.replacementAssetCode);
    if (previous.returnedAssetId && previous.returnedAssetCode) returnedCodes.set(previous.returnedAssetId, previous.returnedAssetCode);
  }
  const replacementIds = [...new Set(input.items.map((item) => item.replacementAssetId)
    .filter((assetId) => !replacementCodes.has(assetId)))];
  const returnedIds = [...new Set(input.items.map((item) => item.returnedAssetId)
    .filter((assetId) => !returnedCodes.has(assetId)))];
  const replacements = replacementIds.length ? (await client.query(`SELECT asset.id::text,asset.asset_code FROM public.assets asset
    JOIN public.asset_inventory_settings settings ON settings.singleton=true
      AND settings.it_stock_location_id=asset.location_id
    WHERE asset.id=ANY($1::bigint[]) AND asset.status='In Stock'
    ORDER BY asset.id FOR SHARE OF asset`, [replacementIds])).rows : [];
  const returned = returnedIds.length ? (await client.query(`SELECT a.id::text,a.asset_code FROM public.assets a
    ${assetHolderJoins}
    WHERE a.id=ANY($1::bigint[]) AND holder.id=$2
    ORDER BY a.id FOR SHARE OF a`, [returnedIds, input.userId])).rows : [];
  for (const asset of replacements) replacementCodes.set(asset.id, asset.asset_code);
  for (const asset of returned) returnedCodes.set(asset.id, asset.asset_code);
  if (replacementIds.some((assetId) => !replacementCodes.has(assetId))) {
    fail('เลือกได้เฉพาะ Asset ทดแทนที่อยู่ในคลัง IT และมีสถานะ In Stock กรุณาเลือกใหม่', 409);
  }
  if (returnedIds.some((assetId) => !returnedCodes.has(assetId))) {
    fail('Asset ที่เลือกคืนไม่ได้อยู่ในความครอบครองของพนักงาน กรุณาเลือกใหม่', 409);
  }
  return input.items.map((item) => ({ ...item,
    returnedAssetCode: returnedCodes.get(item.returnedAssetId),
    replacementAssetCode: replacementCodes.get(item.replacementAssetId) }));
}

export async function createRequisition(body, accountId, pool = getDbPool()) {
  const input = parseRequisition(body);
  workflowId(accountId);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`asset-requisition:${input.requestId}`]);
    const existing = (await client.query('SELECT id::text,created_by_account_id::text,request_payload FROM public.asset_requisitions WHERE request_id=$1', [input.requestId])).rows[0];
    if (existing) {
      if (existing.created_by_account_id !== accountId || !isDeepStrictEqual(existing.request_payload, input)) fail('หมายเลขคำขอถูกใช้กับข้อมูลอื่นแล้ว', 409);
      await client.query('COMMIT');
      return { id: existing.id };
    }
    const employee = (await client.query(`SELECT u.id::text,u.employee_code,u.full_name,u.nickname,u.is_active,
      u.position,d.name AS department_name,l.name AS location_name
      FROM public."user" u LEFT JOIN public.departments d ON d.id=u.department_id
      LEFT JOIN public.locations l ON l.id=u.location_id WHERE u.id=$1 FOR SHARE OF u`, [input.userId])).rows[0];
    if (!employee?.is_active) fail('ไม่พบพนักงานที่ใช้งานอยู่ กรุณาเลือกพนักงานใหม่');
    const savedItems = await snapshotItems(client, input);
    const account = (await client.query('SELECT display_name FROM public.app_accounts WHERE id=$1', [accountId])).rows[0];
    if (!account) fail('ไม่พบบัญชีผู้บันทึก', 403);
    const documentNo = await nextDocumentNumber(client, 'REQ');
    const result = (await client.query(`INSERT INTO public.asset_requisitions
      (request_id,user_id,requested_date,request_kind,reason,it_staff_name,employee_snapshot,items,request_payload,created_by_account_id,created_by_name,document_no)
      VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12) RETURNING id::text,document_no`,
    [input.requestId,input.userId,input.requestedDate,input.kind,input.reason,input.itStaffName,JSON.stringify(employee),
      JSON.stringify(savedItems),JSON.stringify(input),accountId,account.display_name,documentNo])).rows[0];
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

// รายการ Accessory ที่จ่ายตามใบนี้แล้วต้องคงอยู่ครบและเหมือนเดิม (แก้ได้เฉพาะรายการที่ยังไม่จ่าย)
export function lockIssuedItems(existing, input, issuedKeys) {
  const frozen = new Map();
  if (!issuedKeys.length) return frozen;
  if (input.userId !== existing.user_id) fail('มีการจ่าย Accessory ตามใบนี้แล้ว จึงเปลี่ยนพนักงานไม่ได้', 409);
  if (input.kind !== existing.request_kind) fail('มีการจ่าย Accessory ตามใบนี้แล้ว จึงเปลี่ยนประเภทคำขอไม่ได้', 409);
  for (const key of issuedKeys) {
    const saved = existing.items.find((item) => isAccessory(item) && item.key === key);
    const next = input.items.find((item) => isAccessory(item) && item.key === key);
    if (!saved || !next || next.quantity !== saved.quantity ||
        (saved.returnedAccessoryId ? next.returnedAccessoryId !== saved.returnedAccessoryId : next.accessoryTypeId !== saved.accessoryTypeId)) {
      fail(`รายการ Accessory "${saved?.name ?? ''}" จ่ายไปแล้ว จึงแก้ไขหรือลบไม่ได้`, 409);
    }
    frozen.set(key, saved);
  }
  return frozen;
}

export async function updateRequisition(id, body, accountId, pool = getDbPool()) {
  workflowId(id);
  const input = parseRequisition(body);
  workflowId(accountId);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = (await client.query(`SELECT id::text,request_id::text,user_id::text,request_kind,requested_date::text,reason,
      it_staff_name,employee_snapshot,items,request_payload FROM public.asset_requisitions WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (!existing) fail('ไม่พบใบขอเบิก', 404);
    if (existing.request_id !== input.requestId) fail('หมายเลขคำขอไม่ตรงกับเอกสาร', 409);
    const employee = (await client.query(`SELECT u.id::text,u.employee_code,u.full_name,u.nickname,u.is_active,
      u.position,d.name AS department_name,l.name AS location_name
      FROM public."user" u LEFT JOIN public.departments d ON d.id=u.department_id
      LEFT JOIN public.locations l ON l.id=u.location_id WHERE u.id=$1 FOR SHARE OF u`, [input.userId])).rows[0];
    if (!employee?.is_active) fail('ไม่พบพนักงานที่ใช้งานอยู่ กรุณาเลือกพนักงานใหม่');
    const previousItems = existing.items.map((item, index) => ({
      ...item,
      returnedAssetId: existing.user_id === input.userId ? item.returnedAssetId || '' : '',
      returnedAssetCode: existing.user_id === input.userId ? item.returnedAssetCode || '' : '',
      replacementAssetId: item.replacementAssetId ||
        existing.request_payload?.items?.[index]?.originalAssetId || '',
    }));
    const frozen = lockIssuedItems(existing, input,
      (await client.query('SELECT item_key::text FROM public.asset_requisition_issues WHERE requisition_id=$1', [id])).rows.map((row) => row.item_key));
    const savedItems = await snapshotItems(client, input, previousItems, frozen);
    const account = (await client.query('SELECT display_name FROM public.app_accounts WHERE id=$1 AND is_active', [accountId])).rows[0];
    if (!account) fail('ไม่พบบัญชีผู้บันทึก', 403);
    const revisionNo = Number((await client.query(`SELECT COALESCE(MAX(revision_no),0)+1 AS next_revision
      FROM public.asset_requisition_revisions WHERE requisition_id=$1`, [id])).rows[0].next_revision);
    await client.query(`INSERT INTO public.asset_requisition_revisions
      (requisition_id,revision_no,request_payload,request_kind,requested_date,reason,it_staff_name,employee_snapshot,items,modified_by_account_id,modified_by_name)
      VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11)`,
    [id,revisionNo,JSON.stringify(existing.request_payload),existing.request_kind,existing.requested_date,existing.reason,
      existing.it_staff_name,JSON.stringify(existing.employee_snapshot),JSON.stringify(existing.items),accountId,account.display_name]);
    await client.query(`UPDATE public.asset_requisitions SET user_id=$2,requested_date=$3,request_kind=$4,reason=$5,it_staff_name=$6,
      employee_snapshot=$7::jsonb,items=$8::jsonb,request_payload=$9::jsonb,updated_at=now() WHERE id=$1`,
    [id,input.userId,input.requestedDate,input.kind,input.reason,input.itStaffName,JSON.stringify(employee),
      JSON.stringify(savedItems),JSON.stringify(input)]);
    await client.query('COMMIT');
    return { id, revisionNo };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function getRequisition(id, db = { query }) {
  workflowId(id);
  const result = (await db.query(`SELECT id::text,document_no,request_id::text,user_id::text,requested_date::text,request_kind,reason,
    it_staff_name,employee_snapshot,items,request_payload,created_by_name,updated_at
    FROM public.asset_requisitions WHERE id=$1`, [id])).rows[0];
  if (!result) fail('ไม่พบใบขอเบิก', 404);
  result.revisions = (await db.query(`SELECT revision_no,request_kind,requested_date::text,reason,it_staff_name,
    employee_snapshot,items,modified_by_name,modified_at FROM public.asset_requisition_revisions
    WHERE requisition_id=$1 ORDER BY revision_no DESC`, [id])).rows;
  result.issues = result.items.some(isAccessory) ? (await db.query(`SELECT i.item_key::text,i.quantity,i.issued_date::text,
      i.returned_action,i.issued_by_name,s.brand,s.model,s.serial_number
    FROM public.asset_requisition_issues i JOIN public.accessory_stock_items s ON s.id=i.stock_item_id
    WHERE i.requisition_id=$1 ORDER BY i.id`, [id])).rows : [];
  return result;
}

// ของในคลังที่จ่ายได้ สำหรับรายการ Accessory ในใบขอเบิก (เฉพาะประเภทที่อยู่ในใบ และมียอดคงเหลือ)
export async function getRequisitionIssueStock(request, db = { query }) {
  const typeIds = [...new Set(request.items.filter(isAccessory).map((item) => item.accessoryTypeId).filter(Boolean))];
  if (!typeIds.length) return [];
  return (await db.query(`SELECT s.id::text,s.accessory_type_id::text,s.brand,s.model,s.serial_number,s.available_quantity
    FROM public.accessory_stock_items s JOIN public.accessory_types t ON t.id=s.accessory_type_id
    WHERE s.accessory_type_id=ANY($1::bigint[]) AND s.available_quantity>0 AND t.is_active
    ORDER BY s.brand NULLS FIRST,s.model NULLS FIRST,s.id`, [typeIds])).rows;
}

export async function getRequisitionOptions(db = { query }) {
  const [users, types, stockAssets, heldAssets, accessoryTypes, heldAccessories] = await Promise.all([
    db.query(`SELECT u.id::text,u.employee_code,u.full_name,u.nickname,u.is_active,
      d.name AS department_name,l.name AS location_name FROM public."user" u
      LEFT JOIN public.departments d ON d.id=u.department_id LEFT JOIN public.locations l ON l.id=u.location_id
      WHERE u.is_active ORDER BY u.full_name,u.id`),
    db.query('SELECT id::text,name FROM public.asset_types ORDER BY name,id'),
    db.query(`SELECT a.id::text,a.asset_code,a.asset_name,a.serial_number
      FROM public.assets a JOIN public.asset_inventory_settings settings ON settings.singleton=true
        AND settings.it_stock_location_id=a.location_id
      WHERE a.status='In Stock' AND NULLIF(BTRIM(a.asset_code),'') IS NOT NULL ORDER BY a.asset_code,a.id`),
    db.query(`SELECT a.id::text,a.asset_code,a.asset_name,a.serial_number,holder.id::text AS holder_id
      FROM public.assets a ${assetHolderJoins}
      WHERE holder.id IS NOT NULL AND NULLIF(BTRIM(a.asset_code),'') IS NOT NULL ORDER BY a.asset_code,a.id`),
    db.query(`SELECT t.id::text,t.name,COALESCE(SUM(s.available_quantity),0)::int AS available
      FROM public.accessory_types t LEFT JOIN public.accessory_stock_items s ON s.accessory_type_id=t.id
      WHERE t.is_active GROUP BY t.id,t.name ORDER BY t.name,t.id`),
    db.query(`SELECT * FROM (SELECT ea.id::text,ea.user_id::text,t.name AS type_name,ea.brand,ea.model,ea.serial_number,
        ea.quantity-ea.returned_quantity-ea.transferred_quantity-ea.disposed_quantity AS remaining
      FROM public.employee_accessories ea JOIN public.accessory_types t ON t.id=ea.accessory_type_id
      JOIN public."user" u ON u.id=ea.user_id AND u.is_active
      WHERE ea.returned_date IS NULL) held WHERE remaining>0 ORDER BY type_name,id`),
  ]);
  return { users: users.rows, types: types.rows, stockAssets: stockAssets.rows, heldAssets: heldAssets.rows,
    accessoryTypes: accessoryTypes.rows, heldAccessories: heldAccessories.rows };
}

export async function listRequisitions({ search = '', kind = '', page = 1 } = {}, db = { query }) {
  if (typeof search !== 'string' || search.length > 200 || !['', 'additional', 'replacement'].includes(kind) ||
      !Number.isSafeInteger(page) || page < 1 || page > 100000) fail('ตัวกรองคำขอไม่ถูกต้อง');
  // Escape LIKE metacharacters so employee codes and text are searched literally.
  const pattern = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const rows = (await db.query(`SELECT id::text,document_no,requested_date::text,request_kind,employee_snapshot,items,reason
    FROM public.asset_requisitions
    WHERE ($1='' OR request_kind=$1)
      AND (concat_ws(' ', document_no, employee_snapshot->>'full_name',
        employee_snapshot->>'nickname',employee_snapshot->>'employee_code',employee_snapshot->>'department_name',reason,items::text) ILIKE $2)
    ORDER BY id DESC LIMIT 51 OFFSET $3`, [kind,pattern,(page - 1) * 50])).rows;
  return { rows: rows.slice(0, 50), hasNext: rows.length > 50 };
}

// อ้างอิงใบขอเบิกสำหรับ Log การใช้งาน: เลขที่ + ลิงก์ + พนักงาน
export async function requisitionRef(id, db = getDbPool()) {
  const row = (await db.query('SELECT id::text,document_no,user_id::text FROM public.asset_requisitions WHERE id=$1', [workflowId(id)])).rows[0];
  if (!row) return { ref: `ใบขอเบิก #${id}` };
  return { ref: requisitionNumber(row), href: `/reports/requisitions/${row.id}`, employeeId: row.user_id };
}
