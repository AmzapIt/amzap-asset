// รับของเข้า (หน้า /receive): สร้าง Asset หลายชิ้นในครั้งเดียว รหัสเรียงต่อกัน
// ทุกชิ้นได้ข้อมูลชุดเดียวกัน ยกเว้น Serial รายละเอียดเฉพาะ และแผนกที่ดูแล (กรณีใช้งานอยู่แล้ว) ที่กรอกแยกได้
// ทั้งชุดอยู่ใน transaction เดียว: ชิ้นใดไม่ผ่าน = ไม่บันทึกเลยสักชิ้น
import { randomUUID } from "node:crypto";
import { assetCodeSeriesPattern, buildAssetCode, parseRegistrationSiteId } from "./asset-code.js";
import { parseAssetDetails, typeLayout } from "./asset-categories.js";
import { parseSubtypeId, validateAssetSubtype } from "./asset-subtypes.js";
import { AssetWorkflowError } from "./asset-scan.js";

export const MAX_RECEIVE_QUANTITY = 100;

const fail = (message, status = 400) => { throw new AssetWorkflowError(message, status); };

function text(value, label, max, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) fail(`กรุณากรอก${label}`);
    return null;
  }
  if (typeof value !== "string") fail(`${label}ไม่ถูกต้อง`);
  const cleaned = value.trim();
  if (!cleaned) {
    if (required) fail(`กรุณากรอก${label}`);
    return null;
  }
  if (cleaned.length > max) fail(`${label}ยาวเกิน ${max} ตัวอักษร`);
  return cleaned;
}

function date(value, label) {
  const cleaned = text(value, label, 10);
  if (cleaned === null) return null;
  const parsed = new Date(`${cleaned}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== cleaned) {
    fail(`${label}ไม่ใช่วันที่ที่ถูกต้อง`);
  }
  return cleaned;
}

function id(value, label, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) fail(`กรุณาเลือก${label}`);
    return null;
  }
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) fail(`${label}ไม่ถูกต้อง`);
  return value;
}

// แผนกที่ดูแลรายชิ้น ยาวเท่า quantity · ไม่ส่งมา = ทุกชิ้นใช้แผนกหลัก · ช่องที่ไม่ส่ง (undefined) = แผนกหลัก
function departmentList(raw, quantity, fallback) {
  if (raw == null) return Array(quantity).fill(fallback);
  if (!Array.isArray(raw)) fail("แผนกที่ดูแลรายชิ้นไม่ถูกต้อง");
  if (raw.length > quantity) fail("จำนวนแผนกที่ดูแลมากกว่าจำนวนชิ้น");
  return Array.from({ length: quantity }, (_, index) => (
    raw[index] === undefined ? fallback : id(raw[index], `แผนกที่ดูแลชิ้นที่ ${index + 1}`)
  ));
}

// รายละเอียดเฉพาะรายชิ้น ยาวไม่เกิน quantity · ไม่ส่งมา = ทุกชิ้นใช้ชุดหลัก · ช่องที่เป็น null/undefined = ชุดหลัก
// ตรวจแค่รูปแบบที่นี่ ค่าแต่ละช่องตรวจตามประเภทใน receiveAssets
function detailsListInput(raw, quantity) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("รายละเอียดเฉพาะรายชิ้นไม่ถูกต้อง");
  if (raw.length > quantity) fail("จำนวนรายละเอียดรายชิ้นมากกว่าจำนวนชิ้น");
  return Array.from({ length: quantity }, (_, index) => {
    const item = raw[index];
    if (item == null) return null;
    if (typeof item !== "object" || Array.isArray(item)) fail(`รายละเอียดเฉพาะชิ้นที่ ${index + 1} ไม่ถูกต้อง`);
    return item;
  });
}

/**
 * ตรวจข้อมูลจากหน้ารับของเข้า (ยังไม่แตะฐานข้อมูล)
 * คืนค่าที่ทำความสะอาดแล้ว · serials ยาวเท่า quantity (ช่องว่าง = null)
 */
export function parseReceiveInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("ข้อมูลที่ส่งมาไม่ถูกต้อง");
  let registrationSiteId;
  try { registrationSiteId = parseRegistrationSiteId(body.registrationSiteId); } catch (error) { fail(error.message); }

  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_RECEIVE_QUANTITY) {
    fail(`จำนวนต้องเป็น 1–${MAX_RECEIVE_QUANTITY} ชิ้น`);
  }
  if (typeof body.startNumber !== "string" || !/^\d{3}$/.test(body.startNumber) || Number(body.startNumber) < 1) {
    fail("เลขเริ่มต้นต้องเป็นเลข 3 หลัก เช่น 001");
  }
  const startNumber = Number(body.startNumber);
  if (startNumber + quantity - 1 > 999) fail(`เลขรหัสเกิน 999 (เริ่ม ${body.startNumber} จำนวน ${quantity} ชิ้น)`);

  if (body.serials != null && !Array.isArray(body.serials)) fail("Serial ไม่ถูกต้อง");
  const rawSerials = body.serials ?? [];
  if (rawSerials.length > quantity) fail("จำนวน Serial มากกว่าจำนวนชิ้น");
  const serials = Array.from({ length: quantity }, (_, index) => text(rawSerials[index], `Serial ชิ้นที่ ${index + 1}`, 150));
  const seen = new Set();
  for (const serial of serials) {
    if (!serial) continue;
    const key = serial.toUpperCase();
    if (seen.has(key)) fail(`Serial ซ้ำกันในชุดนี้: ${serial}`);
    seen.add(key);
  }

  const purchasePrice = text(body.purchasePrice, "ราคาต่อชิ้น", 20);
  if (purchasePrice !== null && !/^\d{1,10}(\.\d{1,2})?$/.test(purchasePrice)) {
    fail("ราคาต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง");
  }
  const warrantyStart = date(body.warrantyStart, "วันเริ่มประกัน");
  const warrantyEnd = date(body.warrantyEnd, "วันหมดประกัน");
  if (warrantyStart && warrantyEnd && warrantyEnd < warrantyStart) fail("วันหมดประกันต้องไม่ก่อนวันเริ่มประกัน");

  const placement = body.placement ?? "stock";
  if (!["stock", "in_use"].includes(placement)) fail("สถานะตอนรับเข้าไม่ถูกต้อง");
  const stockLocationId = id(body.stockLocationId, "คลัง", { required: placement === "stock" });
  const installLocationId = id(body.installLocationId, "สถานที่ใช้งาน", { required: placement === "in_use" });
  const responsibleDepartmentId = placement === "in_use" ? id(body.responsibleDepartmentId, "แผนกที่ดูแล") : null;
  const responsibleDepartmentIds = placement === "in_use"
    ? departmentList(body.responsibleDepartmentIds, quantity, responsibleDepartmentId)
    : Array(quantity).fill(null);

  return {
    registrationSiteId,
    typeId: id(body.typeId, "ประเภท", { required: true }),
    subtypeId: body.subtypeId ?? null,
    assetName: text(body.assetName, "ชื่อ", 200, { required: true }),
    brand: text(body.brand, "ยี่ห้อ", 100),
    model: text(body.model, "รุ่น", 150),
    description: text(body.description, "รายละเอียด", 10000),
    notes: text(body.notes, "หมายเหตุ", 10000),
    receivedDate: date(body.receivedDate, "วันที่รับ"),
    quantity,
    startNumber,
    serials,
    details: body.details ?? null,
    detailsList: detailsListInput(body.detailsList, quantity),
    purchaseDate: date(body.purchaseDate, "วันที่ซื้อ"),
    purchasePrice,
    vendorId: id(body.vendorId, "ผู้ขาย"),
    poNumber: text(body.poNumber, "PO", 100),
    invoiceNumber: text(body.invoiceNumber, "Invoice", 100),
    warrantyStart,
    warrantyEnd,
    warrantyType: text(body.warrantyType, "ประเภทประกัน", 100),
    costCenter: text(body.costCenter, "Cost Center", 100),
    placement,
    stockLocationId: placement === "stock" ? stockLocationId : null,
    installLocationId: placement === "in_use" ? installLocationId : null,
    responsibleDepartmentId,
    responsibleDepartmentIds,
  };
}

// เลข 3 หลักของชิ้นที่ index (0 = ชิ้นแรก)
export function runningNumbers(startNumber, quantity) {
  return Array.from({ length: quantity }, (_, index) => String(startNumber + index).padStart(3, "0"));
}

/**
 * บันทึกการรับเข้าทั้งชุด · client ต้องอยู่ใน transaction (BEGIN แล้ว) ผู้เรียก COMMIT/ROLLBACK เอง
 * คืน { batchId, assets: [{id, asset_code}], placement, placeLabel }
 */
export async function receiveAssets(client, input, accountId) {
  const [type, site] = await Promise.all([
    client.query(
      `SELECT t.id, t.prefix, c.form_type
       FROM public.asset_types t JOIN public.asset_categories c ON c.id=t.category_id AND c.is_active
       WHERE t.id=$1 AND t.is_active`,
      [input.typeId],
    ),
    client.query("SELECT id, site_code FROM public.asset_registration_sites WHERE id=$1 AND is_active", [input.registrationSiteId]),
  ]);
  if (!type.rowCount) fail("ไม่พบประเภทที่เลือก หรือถูกปิดใช้งาน");
  if (!site.rowCount) fail("ไม่พบบริษัทที่เลือก หรือถูกปิดใช้งาน");
  const assetType = type.rows[0];
  const layout = typeLayout(assetType);
  if (layout.isIt && input.placement === "in_use") fail("อุปกรณ์ IT ต้องรับเข้าคลังก่อน แล้วจึงมอบหมาย");

  let baseDetails;
  try { baseDetails = parseAssetDetails(input.details, assetType); } catch (error) { fail(error.message); }
  const details = Array.from({ length: input.quantity }, (_, index) => {
    const own = input.detailsList?.[index];
    if (own == null) return baseDetails;
    try { return parseAssetDetails(own, assetType); } catch (error) { return fail(`ชิ้นที่ ${index + 1}: ${error.message}`); }
  });
  const serials = layout.serial ? input.serials : input.serials.map(() => null);
  const subtypeId = await validateAssetSubtype(client, parseSubtypeId(input.subtypeId), assetType.id);

  if (input.vendorId && !(await client.query("SELECT 1 FROM public.vendors WHERE id=$1 AND is_active", [input.vendorId])).rowCount) {
    fail("ไม่พบผู้ขาย หรือถูกปิดใช้งาน");
  }

  let placeId;
  let placeLabel;
  if (input.placement === "stock") {
    const stock = (await client.query(
      "SELECT id::text AS id, public.location_label(id) AS label FROM public.locations WHERE id=$1 AND is_stock AND is_active",
      [input.stockLocationId],
    )).rows[0];
    if (!stock) fail("คลังที่เลือกไม่ถูกต้อง หรือถูกปิดใช้งาน");
    placeId = stock.id;
    placeLabel = stock.label;
  } else {
    const place = (await client.query(
      "SELECT id::text AS id, public.location_label(id) AS label, is_stock FROM public.locations WHERE id=$1 AND is_active",
      [input.installLocationId],
    )).rows[0];
    if (!place) fail("ไม่พบสถานที่ใช้งาน หรือถูกปิดใช้งาน");
    if (place.is_stock) fail("ของที่ใช้งานอยู่แล้วต้องเลือกสถานที่ใช้งาน ไม่ใช่คลัง");
    const departmentIds = [...new Set(input.responsibleDepartmentIds.filter(Boolean))];
    if (departmentIds.length) {
      const found = (await client.query(
        "SELECT count(*)::int AS n FROM public.departments WHERE id=ANY($1::bigint[]) AND is_active", [departmentIds],
      )).rows[0].n;
      if (found !== departmentIds.length) fail("ไม่พบแผนกที่ดูแล หรือแผนกถูกปิดใช้งาน");
    }
    placeId = place.id;
    placeLabel = place.label;
  }

  // ล็อกเลขรันของประเภทนี้ แล้วตรวจว่าเลขทั้งช่วงยังว่าง
  await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [assetType.id]);
  const numbers = runningNumbers(input.startNumber, input.quantity);
  const pattern = assetCodeSeriesPattern(site.rows[0].site_code, assetType.prefix);
  const used = (await client.query(
    `SELECT asset_code FROM public.assets
     WHERE asset_type_id=$1 AND asset_code ~ $2 AND right(asset_code,3)=ANY($3::text[])
     ORDER BY asset_code`,
    [assetType.id, pattern, numbers],
  )).rows.map((row) => row.asset_code);
  if (used.length) {
    fail(`รหัสในช่วงนี้ถูกใช้แล้ว: ${used.slice(0, 5).join(", ")}${used.length > 5 ? ` และอีก ${used.length - 5}` : ""} · เปลี่ยนเลขเริ่มต้น`, 409);
  }

  const today = (await client.query(
    "SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date::text AS today",
  )).rows[0].today;
  const batchId = randomUUID();
  const installed = input.placement === "in_use";
  const created = [];

  for (const [index, number] of numbers.entries()) {
    const asset = (await client.query(
      `INSERT INTO public.assets (asset_code, asset_type_id, subtype_id, registration_site_id, received_date,
         asset_name, brand, model, serial_number, description, status, purchase_date, purchase_price, currency,
         po_number, invoice_number, warranty_start, warranty_end, warranty_type, cost_center, notes,
         location_id, vendor_id, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'THB',$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb)
       RETURNING id::text AS id, asset_code`,
      [
        buildAssetCode(site.rows[0].site_code, assetType.prefix, number), assetType.id, subtypeId,
        input.registrationSiteId, input.receivedDate ?? today, input.assetName, input.brand, input.model,
        serials[index], input.description, installed ? "In Use" : "In Stock", input.purchaseDate, input.purchasePrice,
        input.poNumber, input.invoiceNumber, input.warrantyStart, input.warrantyEnd, input.warrantyType,
        input.costCenter, input.notes, placeId, input.vendorId, JSON.stringify(details[index]),
      ],
    )).rows[0];
    await client.query(
      `INSERT INTO public.asset_stock_receipts
       (asset_id,receipt_type,receipt_date,asset_condition,reason,received_by_account_id,batch_id,stock_location_id)
       VALUES ($1,'new',$2,'ready',$3,$4,$5,$6)`,
      [asset.id, today, installed ? `รับเข้าพร้อมใช้งานที่ ${placeLabel}` : `รับเข้า${placeLabel}`, accountId, batchId,
        installed ? null : placeId],
    );
    if (installed) {
      // ผูกเป็น Asset ส่วนกลาง ณ สถานที่ใช้งาน แบบเดียวกับปุ่มมอบหมายในหน้า Asset Detail
      const assignment = (await client.query(
        `INSERT INTO public.asset_assignments(asset_id,assigned_to,department_id,location_id,assigned_date,assignment_notes,assignment_type)
         VALUES($1,NULL,$2,$3,$4,$5,'shared') RETURNING id::text AS id`,
        [asset.id, input.responsibleDepartmentIds[index], placeId, today, "รับเข้าพร้อมใช้งาน"],
      )).rows[0];
      await client.query(
        `INSERT INTO public.asset_audit_logs
          (asset_id,record_id,table_name,action,old_values,new_values,changed_by_account_id)
         VALUES ($1,$1,'assets','ISSUE',$2::jsonb,$3::jsonb,$4)`,
        [asset.id, JSON.stringify({ status: null, location_id: null, asset_owner_id: null }),
          JSON.stringify({ status: "In Use", location_id: placeId, asset_owner_id: null, assignment_id: assignment.id,
            date: today, assignment_type: "shared", department_id: input.responsibleDepartmentIds[index] }), accountId],
      );
    }
    created.push(asset);
  }

  return { batchId, assets: created, placement: input.placement, placeLabel };
}
