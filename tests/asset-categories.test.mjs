import assert from "node:assert/strict";
import test from "node:test";
import {
  detailEntries, formatAssetDetails, formatDimensions, formTypeLabel, isValidFormType, parseAssetDetails, parseDimensions, typeLayout,
} from "../lib/asset-categories.js";
import { displayedCounts, filterAssets } from "../lib/asset-list-filters.js";
import { assetChanges } from "../lib/asset-history.js";
import { parseAssetLinkFilters } from "../lib/dashboard-summary.js";
import { MASTER_KINDS, masterConfig } from "../lib/master-config.js";
import { MASTER_USAGE } from "../lib/master-usage.js";

test("IT form keeps the full IT form and never stores details", () => {
  assert.deepEqual(typeLayout({ prefix: "NB", form_type: "it" }), { isIt: true, serial: true, fields: [] });
  // ไม่รู้แบบฟอร์ม (ข้อมูลยังโหลดไม่เสร็จ) ถือเป็นแบบ IT ไม่ซ่อนช่องเดิม
  assert.equal(typeLayout(null).isIt, true);
  assert.deepEqual(parseAssetDetails({ size: "120" }, { prefix: "NB", form_type: "it" }), {});
  assert.equal(isValidFormType("general"), true);
  assert.equal(isValidFormType("machinery"), false);
  assert.equal(formTypeLabel("general"), "แบบทั่วไป");
});

test("general types have their own fields; types without a set get the basic set", () => {
  assert.deepEqual(typeLayout({ prefix: "FN", form_type: "general" }), {
    isIt: false, serial: false, fields: ["size", "material", "color"],
  });
  assert.equal(typeLayout({ prefix: "vh", form_type: "general" }).fields.includes("licensePlate"), true);
  assert.equal(typeLayout({ prefix: "MC", form_type: "general" }).serial, true);
  assert.deepEqual(typeLayout({ prefix: "PPE", form_type: "general" }), { isIt: false, serial: true, fields: ["size", "color"] });
});

test("details keep only the type's fields, trimmed, and validate dates and years", () => {
  const fn = { prefix: "FN", form_type: "general" };
  assert.deepEqual(
    parseAssetDetails({ size: " 120×60×75 ซม. ", material: "", color: "ขาว", licensePlate: "กก 1234" }, fn),
    { size: "120×60×75 ซม.", color: "ขาว" },
  );
  const vh = { prefix: "VH", form_type: "general" };
  assert.deepEqual(parseAssetDetails({ taxExpiry: "2027-02-28", manufactureYear: "2024" }, vh),
    { manufactureYear: "2024", taxExpiry: "2027-02-28" });
  assert.throws(() => parseAssetDetails({ taxExpiry: "2027-02-30" }, vh), /วันหมดภาษี/);
  assert.throws(() => parseAssetDetails({ manufactureYear: "24" }, vh), /ปีที่ผลิต/);
  assert.throws(() => parseAssetDetails({ size: 5 }, fn), /ขนาด/);
  assert.throws(() => parseAssetDetails({ size: "x".repeat(201) }, fn), /ยาวเกิน/);
  assert.throws(() => parseAssetDetails(["size"], fn), /ไม่ถูกต้อง/);
});

test("details display in the type's order with Thai dates", () => {
  const vh = { prefix: "VH", form_type: "general" };
  const details = { insuranceExpiry: "2027-01-05", licensePlate: "กก 1234" };
  assert.deepEqual(detailEntries(details, vh), [["ทะเบียนรถ", "กก 1234"], ["วันหมดประกันภัย", "05/01/2027"]]);
  assert.equal(formatAssetDetails(details, vh), "ทะเบียนรถ: กก 1234 · วันหมดประกันภัย: 05/01/2027");
  assert.equal(formatAssetDetails({}, vh), "");
  assert.equal(formatAssetDetails(null, vh), "");
});

test("asset list filters and counts by category name", () => {
  const assets = [
    { id: "1", asset_type: "Notebook", asset_category: "อุปกรณ์ IT", status: "In Use" },
    { id: "2", asset_type: "เฟอร์นิเจอร์", asset_category: "อุปกรณ์สำนักงาน", status: "In Use" },
    { id: "3", asset_type: "เครื่องจักร", asset_category: "เครื่องจักร", status: "In Stock" },
    { id: "4", asset_type: "Monitor", asset_category: "อุปกรณ์ IT", status: "In Use" },
  ];
  assert.deepEqual(filterAssets(assets, { category: "อุปกรณ์ IT" }).map((a) => a.id), ["1", "4"]);
  const counts = displayedCounts(assets, { category: "อุปกรณ์สำนักงาน", status: "In Use" });
  assert.deepEqual(counts.category, { "": 3, "อุปกรณ์ IT": 2, "อุปกรณ์สำนักงาน": 1, "เครื่องจักร": 0 });
  assert.equal(counts.status["In Stock"], 0);
});

test("history shows changed details as text", () => {
  const changes = assetChanges({ details: { size: "100" } }, { details: { size: "120" } });
  assert.deepEqual(changes, [{ field: "รายละเอียดเฉพาะ", before: "ขนาด: 100", after: "ขนาด: 120" }]);
  assert.deepEqual(assetChanges({ details: { size: "1" } }, { details: { size: "1" } }), []);
});

test("dashboard links carry the category name", () => {
  assert.deepEqual(parseAssetLinkFilters({ category: "อุปกรณ์สำนักงาน" }), { category: "อุปกรณ์สำนักงาน" });
  assert.equal(parseAssetLinkFilters({ category: "x".repeat(151) }), null);
});

test("asset categories are a Master Data kind with type usage", () => {
  assert.ok(MASTER_KINDS.some(([kind]) => kind === "asset_categories"));
  assert.deepEqual(Object.keys(masterConfig.asset_categories.fields), ["name"]);
  assert.match(MASTER_USAGE.asset_categories[0].sql, /FROM public\.asset_types/);
});

test("size splits into width × depth × height and formats back to the stored text", () => {
  assert.deepEqual(parseDimensions(""), { parts: ["", "", ""], unit: "ซม." });
  assert.deepEqual(parseDimensions("120×60×75 ซม."), { parts: ["120", "60", "75"], unit: "ซม." });
  assert.deepEqual(parseDimensions("80 X 40 x 1.5 mm"), { parts: ["80", "40", "1.5"], unit: "มม." });
  assert.deepEqual(parseDimensions("120x60"), { parts: ["120", "60", ""], unit: "ซม." });
  assert.equal(parseDimensions("ใหญ่"), null);
  assert.equal(parseDimensions("1×2×3×4"), null);
  assert.equal(formatDimensions({ parts: ["120", "60", "75"], unit: "ซม." }), "120×60×75 ซม.");
  assert.equal(formatDimensions({ parts: ["120", "", "75"], unit: "นิ้ว" }), "120×75 นิ้ว");
  assert.equal(formatDimensions({ parts: ["", "", ""], unit: "ม." }), "");
});
