// ตัวกรองและตัวเลขในตัวกรองของหน้ารายการ Asset (ใช้ทั้งใน browser และ test)
// ตัวเลขของแต่ละช่องนับตามตัวกรองช่องอื่นที่เลือกอยู่ แต่ไม่นับตามช่องตัวเอง
// จึงตรงกับจำนวนแถวที่จะได้จริงเมื่อกดเลือกตัวเลือกนั้น
import { ASSET_ISSUES } from "./dashboard-summary.js";

const SEARCH_FIELDS = (asset) => [
  asset.asset_code, asset.legacy_asset_codes, asset.asset_type, asset.asset_subtype, asset.asset_name,
  asset.brand, asset.model, asset.serial_number, asset.owner_name, asset.current_holder,
  asset.is_shared ? "ส่วนกลาง" : "", asset.shared_department, asset.location, asset.department, asset.status,
];

// สร้างเงื่อนไขเฉพาะช่องที่เลือกไว้ ครั้งเดียวต่อรอบ · filters = { search, issue, category, type, subtype, status, location, holder }
// ช่องที่ว่างไม่ถูกเช็กเลย และคำค้นหาแปลงเป็นตัวพิมพ์เล็กครั้งเดียว
function buildChecks(filters, today) {
  const checks = [];
  const keyword = String(filters.search ?? "").toLowerCase().trim();
  if (keyword) checks.push(["search", (asset) => SEARCH_FIELDS(asset).some((field) => String(field ?? "").toLowerCase().includes(keyword))]);
  const issue = filters.issue && ASSET_ISSUES[filters.issue];
  if (issue) checks.push(["issue", (asset) => issue.match(asset, today)]);
  const exact = (key, field) => {
    const value = filters[key];
    if (!value) return;
    checks.push([key, value === "__none__" ? (asset) => !asset[field] : (asset) => asset[field] === value]);
  };
  // หมวด: ชื่อหมวดจาก Master (asset_category)
  exact("category", "asset_category");
  exact("type", "asset_type");
  exact("subtype", "asset_subtype");
  if (filters.status) checks.push(["status", (asset) => asset.status === filters.status]);
  exact("location", "location");
  const holder = filters.holder;
  if (holder === "assigned") checks.push(["holder", (asset) => Boolean(asset.current_holder)]);
  if (holder === "shared") checks.push(["holder", (asset) => Boolean(asset.is_shared)]);
  if (holder === "unassigned") checks.push(["holder", (asset) => !asset.current_holder && !asset.is_shared]);
  return checks;
}

const apply = (assets, checks) => checks.length ? assets.filter((asset) => checks.every(([, test]) => test(asset))) : assets;

export function filterAssets(assets, filters = {}, { today = "" } = {}) {
  return apply(assets, buildChecks(filters, today));
}

function countBy(assets, key) {
  const counts = new Map();
  for (const asset of assets) {
    const value = asset[key];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

// ตัวเลขที่ตัวกรองแต่ละช่องแสดง · "" = ตัวเลือก "ทั้งหมด" · ตัวเลือกที่ไม่มีเครื่องตรงเงื่อนไขได้ 0 (ไม่ซ่อน)
// subtype มีเฉพาะเมื่อเลือก type แล้ว
export function displayedCounts(assets, filters = {}, { today = "" } = {}) {
  const checks = buildChecks(filters, today);
  const base = (skip) => apply(assets, checks.filter(([key]) => key !== skip));
  const facet = (skip, key, noneKey) => {
    const rows = base(skip);
    const counts = countBy(rows, key);
    const out = { "": rows.length };
    for (const value of countBy(assets, key).keys()) out[value] = counts.get(value) ?? 0;
    if (noneKey && assets.some((asset) => !asset[key])) out.__none__ = rows.filter((asset) => !asset[key]).length;
    return out;
  };

  const holderRows = base("holder");
  const holder = { "": holderRows.length, assigned: 0, shared: 0, unassigned: 0 };
  for (const asset of holderRows) {
    if (asset.current_holder) holder.assigned += 1;
    if (asset.is_shared) holder.shared += 1;
    if (!asset.current_holder && !asset.is_shared) holder.unassigned += 1;
  }

  const result = {
    category: facet("category", "asset_category"),
    type: facet("type", "asset_type"),
    status: facet("status", "status"),
    location: facet("location", "location", true),
    holder,
  };
  if (filters.type) {
    const ofType = assets.filter((asset) => asset.asset_type === filters.type);
    const rows = base("subtype");
    const counts = countBy(rows, "asset_subtype");
    result.subtype = { "": rows.length };
    for (const value of countBy(ofType, "asset_subtype").keys()) result.subtype[value] = counts.get(value) ?? 0;
    if (ofType.some((asset) => !asset.asset_subtype)) result.subtype.__none__ = rows.filter((asset) => !asset.asset_subtype).length;
  }
  return result;
}
