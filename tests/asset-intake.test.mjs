import test from "node:test";
import assert from "node:assert/strict";
import { MAX_RECEIVE_QUANTITY, parseReceiveInput, runningNumbers } from "../lib/asset-intake.js";

const base = { registrationSiteId: "1", typeId: "20", assetName: " โต๊ะทำงาน ", quantity: 3, startNumber: "005", stockLocationId: "11" };
const rejects = (patch, pattern) => assert.throws(() => parseReceiveInput({ ...base, ...patch }), pattern);

test("parseReceiveInput cleans a multi-piece stock receipt", () => {
  const input = parseReceiveInput({ ...base, serials: ["A1", "", " B2 "], installLocationId: "99" });
  assert.equal(input.assetName, "โต๊ะทำงาน");
  assert.equal(input.quantity, 3);
  assert.equal(input.startNumber, 5);
  assert.deepEqual(input.serials, ["A1", null, "B2"]);
  assert.equal(input.placement, "stock");
  assert.equal(input.stockLocationId, "11");
  assert.equal(input.installLocationId, null);
  assert.equal(input.responsibleDepartmentId, null);
});

test("parseReceiveInput keeps in-use place and department, drops stock", () => {
  const input = parseReceiveInput({ ...base, placement: "in_use", stockLocationId: "11", installLocationId: "40", responsibleDepartmentId: "7" });
  assert.equal(input.stockLocationId, null);
  assert.equal(input.installLocationId, "40");
  assert.equal(input.responsibleDepartmentId, "7");
});

test("parseReceiveInput rejects bad quantity and code range", () => {
  rejects({ quantity: 0 }, /จำนวน/);
  rejects({ quantity: MAX_RECEIVE_QUANTITY + 1 }, /จำนวน/);
  rejects({ quantity: 1.5 }, /จำนวน/);
  rejects({ startNumber: "5" }, /เลขเริ่มต้น/);
  rejects({ startNumber: "000" }, /เลขเริ่มต้น/);
  rejects({ startNumber: "998", quantity: 3 }, /เกิน 999/);
  assert.equal(parseReceiveInput({ ...base, startNumber: "997", quantity: 3 }).startNumber, 997);
});

test("parseReceiveInput rejects duplicate or extra serials", () => {
  rejects({ serials: ["ab1", "AB1"] }, /Serial ซ้ำ/);
  rejects({ serials: ["1", "2", "3", "4"] }, /มากกว่าจำนวนชิ้น/);
  rejects({ serials: "A1" }, /Serial ไม่ถูกต้อง/);
});

test("parseReceiveInput requires the place for the chosen placement", () => {
  rejects({ stockLocationId: "" }, /คลัง/);
  rejects({ placement: "in_use", installLocationId: "" }, /สถานที่ใช้งาน/);
  rejects({ placement: "repair" }, /สถานะตอนรับเข้า/);
});

test("parseReceiveInput checks required fields, price and dates", () => {
  rejects({ registrationSiteId: "" }, /บริษัท/);
  rejects({ typeId: "" }, /ประเภท/);
  rejects({ assetName: "   " }, /ชื่อ/);
  rejects({ purchasePrice: "-5" }, /ราคา/);
  rejects({ purchasePrice: "1.234" }, /ราคา/);
  rejects({ receivedDate: "2026-02-30" }, /วันที่รับ/);
  rejects({ warrantyStart: "2026-05-01", warrantyEnd: "2026-04-01" }, /วันหมดประกัน/);
  assert.equal(parseReceiveInput({ ...base, purchasePrice: "1500.50" }).purchasePrice, "1500.50");
});

test("runningNumbers pads sequential codes", () => {
  assert.deepEqual(runningNumbers(8, 3), ["008", "009", "010"]);
  assert.deepEqual(runningNumbers(999, 1), ["999"]);
});

test("parseReceiveInput gives every piece the main department unless split", () => {
  const input = parseReceiveInput({ ...base, placement: "in_use", installLocationId: "40", responsibleDepartmentId: "7" });
  assert.deepEqual(input.responsibleDepartmentIds, ["7", "7", "7"]);
  assert.deepEqual(parseReceiveInput(base).responsibleDepartmentIds, [null, null, null]);
});

test("parseReceiveInput accepts per-piece departments for in-use receipts", () => {
  const inUse = { ...base, placement: "in_use", installLocationId: "40", responsibleDepartmentId: "7" };
  assert.deepEqual(parseReceiveInput({ ...inUse, responsibleDepartmentIds: ["7", "9", ""] }).responsibleDepartmentIds, ["7", "9", null]);
  assert.deepEqual(parseReceiveInput({ ...inUse, responsibleDepartmentIds: ["9"] }).responsibleDepartmentIds, ["9", "7", "7"]);
  // เก็บในคลัง: ไม่มีแผนกดูแล แม้จะส่งมา
  assert.deepEqual(parseReceiveInput({ ...base, responsibleDepartmentIds: ["9", "9", "9"] }).responsibleDepartmentIds, [null, null, null]);
  assert.throws(() => parseReceiveInput({ ...inUse, responsibleDepartmentIds: "9" }), /แผนกที่ดูแลรายชิ้น/);
  assert.throws(() => parseReceiveInput({ ...inUse, responsibleDepartmentIds: ["9", "9", "9", "9"] }), /มากกว่าจำนวนชิ้น/);
  assert.throws(() => parseReceiveInput({ ...inUse, responsibleDepartmentIds: ["9", "x"] }), /แผนกที่ดูแลชิ้นที่ 2/);
});
