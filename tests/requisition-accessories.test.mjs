import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { parseRequisition, lockIssuedItems } from "../lib/asset-requisitions.js";
import { issueRequisitionAccessory } from "../lib/accessory-inventory.js";
import { requisitionDefinition } from "../lib/export-files.js";

const KEY = "11111111-2222-4333-8444-555555555555";
const body = (kind = "additional", items) => ({ requestId: "aabbccdd-1234-4567-89ab-123456789012", userId: "54",
  requestedDate: "2026-12-07", kind, reason: "พนักงานใหม่", itStaffName: "IT",
  items: items ?? [
    { name: "Notebook", quantity: 1, details: "", returnedAssetId: "10", replacementAssetId: "11" },
    { category: "accessory", name: "", quantity: 2, accessoryTypeId: "3", returnedAccessoryId: "77", details: "ไร้สาย" },
  ] });

test("a requisition can mix Asset and Accessory lines; Accessory lines keep only the fields for their kind", () => {
  const additional = parseRequisition(body("additional"));
  assert.deepEqual(additional.items[0], { name: "Notebook", quantity: 1, details: "", returnedAssetId: null, replacementAssetId: null });
  assert.deepEqual(additional.items[1], { category: "accessory", key: null, name: "", quantity: 2,
    accessoryTypeId: "3", returnedAccessoryId: null, details: "ไร้สาย" });
  const replacement = parseRequisition(body("replacement"));
  assert.equal(replacement.items[1].accessoryTypeId, null);
  assert.equal(replacement.items[1].returnedAccessoryId, "77");
  // Accessory เปลี่ยนทดแทนได้มากกว่า 1 ชิ้น (Asset ยังต้อง 1 เครื่องต่อรายการ)
  assert.equal(replacement.items[1].quantity, 2);
});

test("Accessory lines reject missing IDs, bad keys, unknown categories and duplicate returns", () => {
  const accessory = (extra) => body("additional", [{ category: "accessory", quantity: 1, accessoryTypeId: "3", ...extra }]);
  for (const bad of [accessory({ accessoryTypeId: "" }), accessory({ accessoryTypeId: "x" }), accessory({ key: "not-a-uuid" }),
    body("additional", [{ category: "consumable", name: "x", quantity: 1 }]),
    body("replacement", [{ category: "accessory", quantity: 1, returnedAccessoryId: "" }]),
    body("replacement", [{ category: "accessory", quantity: 1, returnedAccessoryId: "7" }, { category: "accessory", quantity: 1, returnedAccessoryId: "7" }]),
    body("additional", [{ category: "accessory", quantity: 1, accessoryTypeId: "3", key: KEY }, { category: "accessory", quantity: 1, accessoryTypeId: "4", key: KEY }])]) {
    assert.throws(() => parseRequisition(bad), { status: 400 });
  }
  assert.equal(parseRequisition(accessory({ key: KEY.toUpperCase() })).items[0].key, KEY);
});

test("issued Accessory lines are frozen; employee and kind cannot change once anything is issued", () => {
  const saved = { category: "accessory", key: KEY, name: "Mouse", quantity: 2, accessoryTypeId: "3", returnedAccessoryId: null };
  const existing = { user_id: "54", request_kind: "additional", items: [saved] };
  const input = parseRequisition(body("additional", [{ category: "accessory", key: KEY, quantity: 2, accessoryTypeId: "3", details: "แก้" }]));
  assert.equal(lockIssuedItems(existing, input, []).size, 0);
  assert.equal(lockIssuedItems(existing, input, [KEY]).get(KEY), saved);
  const changed = (patch) => ({ ...input, ...patch });
  for (const next of [changed({ userId: "55" }), changed({ kind: "replacement" }), changed({ items: [] }),
    changed({ items: [{ ...input.items[0], quantity: 3 }] }), changed({ items: [{ ...input.items[0], accessoryTypeId: "4" }] })]) {
    assert.throws(() => lockIssuedItems(existing, next, [KEY]), { status: 409 });
  }
});

test("the PDF adds a type column only when the document has Accessories", () => {
  const request = { id: "1", document_no: "REQ-2026-0001", requested_date: "2026-12-07", request_kind: "replacement",
    employee_snapshot: { full_name: "ทดสอบ" }, reason: "เสีย", it_staff_name: "IT", created_by_name: "IT",
    items: [{ name: "Notebook", quantity: 1, returnedAssetCode: "AMZAP26-NB-001", replacementAssetCode: "AMZAP26-NB-002" },
      { category: "accessory", name: "Mouse", quantity: 1, returnedAccessoryLabel: "Mouse Logitech M100" }] };
  const table = (doc) => doc.content.find((node) => node.table?.headerRows === 1).table.body;
  const mixed = table(requisitionDefinition(request));
  assert.equal(mixed[0][1].text, "ประเภท");
  assert.deepEqual(mixed[2].slice(1, 5), ["Accessory", "Mouse", "Mouse Logitech M100", "ของใหม่จากคลัง"]);
  assert.equal(mixed[1][1], "Asset");
  const assetsOnly = table(requisitionDefinition({ ...request, items: [request.items[0]] }));
  assert.equal(assetsOnly[0].length, 6);
  assert.equal(assetsOnly[0][2].text, "Asset Code ที่คืน");
});

function fakePool(handler) {
  const calls = [];
  const client = { async query(sql, params = []) { const s = sql.replace(/\s+/g, " ").trim(); calls.push([s, params]); return await handler(s, params); }, release() {} };
  return { calls, async connect() { return client; } };
}

function issuePool({ item, issued = false, stockType = "3", held = null }) {
  return fakePool((sql) => {
    if (sql.startsWith("SELECT fingerprint")) return { rows: [] };
    if (sql.startsWith("SELECT id::text,document_no,user_id::text,items")) return { rows: [{ id: "9", document_no: "REQ-2026-0009", user_id: "54", items: [item] }] };
    if (sql.startsWith("SELECT 1 FROM public.asset_requisition_issues")) return { rowCount: issued ? 1 : 0, rows: [] };
    if (sql.startsWith('SELECT id FROM public."user"')) return { rows: [{ id: "54" }] };
    if (sql.startsWith("SELECT id::text,accessory_type_id")) return { rows: [{ id: "5", accessory_type_id: stockType, available_quantity: 10, version: 0, serial_number: null }] };
    if (sql.startsWith("SELECT id FROM public.accessory_types")) return { rows: [{ id: stockType }] };
    if (sql.startsWith("SELECT *,id::text")) return { rows: held ? [held] : [] };
    if (sql.startsWith("SELECT 1 FROM public.employee_offboardings")) return { rowCount: 0, rows: [] };
    if (sql.startsWith("UPDATE public.accessory_stock_items")) return { rows: [{ available_quantity: 8, version: 1 }] };
    if (sql.startsWith("INSERT INTO public.employee_accessories")) return { rows: [{ id: "100" }] };
    if (sql.startsWith("SELECT display_name")) return { rows: [{ display_name: "IT Staff" }] };
    return { rows: [] };
  });
}

test("issuing an additional Accessory line deducts stock, links the holding to the requisition and records the issue", async () => {
  const item = { category: "accessory", key: KEY, name: "Mouse", quantity: 2, accessoryTypeId: "3", returnedAccessoryId: null };
  const pool = issuePool({ item });
  const result = await issueRequisitionAccessory("9", { request_id: randomUUID(), item_key: KEY, stock_item_id: "5" }, "1", pool);
  assert.equal(result.id, "100");
  assert.equal(result.document_no, "REQ-2026-0009");
  const sql = pool.calls.map(([s]) => s);
  const holding = pool.calls.find(([s]) => s.startsWith("INSERT INTO public.employee_accessories"));
  assert.match(holding[0], /requisition_id/);
  assert.equal(holding[1].at(-1), "9");
  assert.equal(holding[1][8], "ตามใบขอเบิก REQ-2026-0009");
  const movement = pool.calls.find(([s]) => s.startsWith("INSERT INTO public.accessory_stock_movements"));
  assert.equal(movement[1][10], "เบิกตามใบขอเบิก REQ-2026-0009");
  assert.equal(movement[1].at(-1), "9");
  assert.ok(sql.some((s) => s.startsWith("INSERT INTO public.asset_requisition_issues")));
  assert.equal(sql.at(-1), "COMMIT");
});

test("issuing refuses a line already issued, a wrong stock type, and a replacement without a decision for the old item", async () => {
  const item = { category: "accessory", key: KEY, name: "Mouse", quantity: 1, accessoryTypeId: "3", returnedAccessoryId: null };
  const send = (pool, extra = {}) => issueRequisitionAccessory("9", { request_id: randomUUID(), item_key: KEY, stock_item_id: "5", ...extra }, "1", pool);
  await assert.rejects(send(issuePool({ item, issued: true })), { status: 409 });
  await assert.rejects(send(issuePool({ item, stockType: "4" })), { status: 400 });
  await assert.rejects(send(issuePool({ item: { ...item, key: randomUUID() } })), { status: 409 });
  const replacement = { ...item, returnedAccessoryId: "77" };
  const held = { id: "77", user_id: "54", stock_item_id: "5", issued_date: "2026-01-01", quantity: 1, returned_quantity: 0,
    transferred_quantity: 0, disposed_quantity: 0, returned_date: null };
  await assert.rejects(send(issuePool({ item: replacement, held })), { status: 400 });
  await assert.rejects(send(issuePool({ item: replacement, held: { ...held, returned_quantity: 1 } }), { returned_action: "return" }), { status: 409 });
  const pool = issuePool({ item: replacement, held });
  const result = await send(pool, { returned_action: "dispose" });
  assert.equal(result.returned_id, "77");
  const closeOld = pool.calls.find(([s]) => s.startsWith("UPDATE public.employee_accessories SET disposed_quantity"));
  assert.ok(closeOld, "old item is disposed");
  const reasons = pool.calls.filter(([s]) => s.startsWith("INSERT INTO public.accessory_stock_movements")).map(([, p]) => p[10]);
  assert.deepEqual(reasons, ["ตัดออก (ชำรุด) · เปลี่ยนทดแทนตาม REQ-2026-0009", "เบิกตามใบขอเบิก REQ-2026-0009"]);
});
