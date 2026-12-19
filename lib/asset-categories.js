// หมวดของ Asset Type มาจาก Master Data (asset_categories, migration 044)
// หมวดกำหนด "แบบฟอร์ม" (form_type) ที่ระบบใช้:
//   it      → ฟอร์ม IT เดิม (Technical / Software / Security / สคริปต์ตรวจเครื่อง) และเข้าคลัง IT เสมอ
//   general → ซ่อนส่วนของ IT เก็บช่องเฉพาะใน assets.details (jsonb) และเลือกใช้งานอยู่/เก็บในคลังได้
// ใช้ร่วมกันทั้ง browser, API และ test

export const FORM_TYPES = [
  { value: "it", label: "แบบ IT", hint: "ช่อง Technical / Security และสคริปต์ตรวจเครื่อง · เครื่องใหม่เข้าคลัง IT เสมอ" },
  { value: "general", label: "แบบทั่วไป", hint: "ช่องเฉพาะตามประเภท เช่น ขนาด วัสดุ · ลงทะเบียนเป็นใช้งานอยู่แล้วหรือเก็บในคลังได้" },
];

export function isValidFormType(value) {
  return FORM_TYPES.some((type) => type.value === value);
}

export function formTypeLabel(value) {
  return FORM_TYPES.find((type) => type.value === value)?.label ?? "แบบ IT";
}

// ไม่ระบุแบบฟอร์ม (ข้อมูลเก่า/ยังโหลดไม่เสร็จ) ถือเป็นแบบ IT เพื่อไม่ซ่อนช่องเดิม
export function isItForm(value) {
  return value !== "general";
}

// ช่องเฉพาะทั้งหมด · type: text (ค่าเริ่มต้น) | year | date | dimensions (กว้าง×ลึก×สูง เก็บเป็นข้อความ)
export const DETAIL_FIELDS = {
  size: { label: "ขนาด", type: "dimensions", placeholder: "เช่น 120×60×75 ซม." },
  material: { label: "วัสดุ", placeholder: "เช่น ไม้, เหล็ก" },
  color: { label: "สี" },
  manufactureYear: { label: "ปีที่ผลิต (ค.ศ.)", type: "year", placeholder: "เช่น 2024" },
  powerKw: { label: "กำลังไฟ (kW)" },
  voltage: { label: "แรงดันไฟ (V)", placeholder: "เช่น 380" },
  productionCapacity: { label: "กำลังการผลิต", placeholder: "เช่น 500 ชิ้น/ชั่วโมง" },
  capacity: { label: "ขนาด / ความจุ", placeholder: "เช่น 18,000 BTU, 100 kVA" },
  maintenanceCycle: { label: "รอบบำรุงรักษา", placeholder: "เช่น ทุก 3 เดือน" },
  calibrationDue: { label: "วันครบกำหนดสอบเทียบ", type: "date" },
  licensePlate: { label: "ทะเบียนรถ" },
  chassisNumber: { label: "เลขตัวถัง" },
  engineNumber: { label: "เลขเครื่องยนต์" },
  taxExpiry: { label: "วันหมดภาษี / พ.ร.บ.", type: "date" },
  insuranceExpiry: { label: "วันหมดประกันภัย", type: "date" },
};

// ช่องเฉพาะตาม Prefix ของประเภท · serial = แสดงช่อง Serial Number เดิม
const TYPE_LAYOUTS = {
  FN: { serial: false, fields: ["size", "material", "color"] },
  OE: { serial: true, fields: ["size", "color"] },
  MC: { serial: true, fields: ["manufactureYear", "powerKw", "voltage", "productionCapacity", "maintenanceCycle"] },
  FAC: { serial: true, fields: ["capacity", "powerKw", "maintenanceCycle"] },
  TL: { serial: true, fields: ["size", "calibrationDue"] },
  VH: { serial: false, fields: ["licensePlate", "chassisNumber", "engineNumber", "manufactureYear", "taxExpiry", "insuranceExpiry"] },
};

// ประเภทแบบทั่วไปที่ยังไม่มีชุดช่องเฉพาะ (เช่น ประเภทในหมวดที่เพิ่มเอง) ใช้ชุดพื้นฐาน
const GENERAL_LAYOUT = { serial: true, fields: ["size", "color"] };

// type = { prefix, form_type } · คืนชุดช่องของประเภท · แบบ IT = ไม่มีช่องเฉพาะ ใช้ฟอร์มเดิม
export function typeLayout(type) {
  if (isItForm(type?.form_type)) return { isIt: true, serial: true, fields: [] };
  const layout = TYPE_LAYOUTS[String(type?.prefix ?? "").toUpperCase()] ?? GENERAL_LAYOUT;
  return { isIt: false, serial: layout.serial, fields: layout.fields };
}

const MAX_DETAIL_LENGTH = 200;

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// ตรวจและทำความสะอาดช่องเฉพาะก่อนบันทึก · เก็บเฉพาะช่องของประเภทนั้นที่มีค่า
// แบบ IT คืน {} เสมอ (ไม่ใช้ details)
export function parseAssetDetails(input, type) {
  const layout = typeLayout(type);
  if (layout.isIt || input == null) return {};
  if (typeof input !== "object" || Array.isArray(input)) throw new Error("รายละเอียดเฉพาะไม่ถูกต้อง");
  const details = {};
  for (const key of layout.fields) {
    const raw = input[key];
    if (raw == null || raw === "") continue;
    const field = DETAIL_FIELDS[key];
    if (typeof raw !== "string") throw new Error(`${field.label} ไม่ถูกต้อง`);
    const value = raw.trim();
    if (!value) continue;
    if (value.length > MAX_DETAIL_LENGTH) throw new Error(`${field.label} ยาวเกิน ${MAX_DETAIL_LENGTH} ตัวอักษร`);
    if (field.type === "date" && !validDate(value)) throw new Error(`${field.label} ไม่ใช่วันที่ที่ถูกต้อง`);
    if (field.type === "year" && !/^(19|20)\d{2}$/.test(value)) throw new Error(`${field.label} ต้องเป็นปี ค.ศ. 4 หลัก เช่น 2024`);
    details[key] = value;
  }
  return details;
}

function displayValue(key, value) {
  if (DETAIL_FIELDS[key]?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }
  return value;
}

// รายการ [label, ค่าที่แสดง] เรียงตามชุดช่องของประเภท · ช่องที่ไม่อยู่ในชุดปัจจุบันแต่มีค่าเดิมต่อท้าย
export function detailEntries(details, type) {
  if (!details || typeof details !== "object") return [];
  const ordered = typeLayout(type).fields;
  const keys = [...ordered, ...Object.keys(details).filter((key) => !ordered.includes(key))];
  return keys
    .filter((key) => DETAIL_FIELDS[key] && typeof details[key] === "string" && details[key])
    .map((key) => [DETAIL_FIELDS[key].label, displayValue(key, details[key])]);
}

// ข้อความรวมสำหรับ Export เช่น "ขนาด: 120×60×75 ซม. · วัสดุ: ไม้"
export function formatAssetDetails(details, type) {
  return detailEntries(details, type).map(([label, value]) => `${label}: ${value}`).join(" · ");
}

// ขนาดแบบแยกช่อง: ฟอร์มกรอก กว้าง / ลึก / สูง + หน่วย แต่เก็บเป็นข้อความเดิม เช่น "120×60×75 ซม."
export const DIMENSION_UNITS = ["ซม.", "มม.", "ม.", "นิ้ว"];
export const DIMENSION_LABELS = ["กว้าง", "ลึก", "สูง"];
const UNIT_ALIASES = { "ซม": "ซม.", "cm": "ซม.", "มม": "มม.", "mm": "มม.", "ม": "ม.", "m": "ม.", "นิ้ว": "นิ้ว", "in": "นิ้ว", '"': "นิ้ว" };
const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
const SEPARATOR = String.raw`\s*[×xX*]\s*`;
const DIMENSION_PATTERN = new RegExp(
  `^${NUMBER}(?:${SEPARATOR}${NUMBER})?(?:${SEPARATOR}${NUMBER})?\\s*(ซม\\.?|มม\\.?|ม\\.?|นิ้ว|cm|mm|m|in|")?$`, "i",
);

// ข้อความ → { parts: [กว้าง, ลึก, สูง], unit } · ค่าว่าง = 3 ช่องว่าง หน่วย ซม. · แยกไม่ได้ (เช่น "ใหญ่") = null
export function parseDimensions(value) {
  const textValue = String(value ?? "").trim();
  if (!textValue) return { parts: ["", "", ""], unit: DIMENSION_UNITS[0] };
  const match = DIMENSION_PATTERN.exec(textValue);
  if (!match) return null;
  const unitKey = (match[4] ?? "").replace(/\.$/, "").toLowerCase();
  return { parts: [match[1], match[2] ?? "", match[3] ?? ""], unit: UNIT_ALIASES[unitKey] ?? DIMENSION_UNITS[0] };
}

// { parts, unit } → "120×60×75 ซม." · ช่องว่างข้ามไป · ไม่มีตัวเลขเลย = ""
export function formatDimensions({ parts, unit }) {
  const numbers = parts.map((part) => String(part ?? "").trim()).filter(Boolean);
  return numbers.length ? `${numbers.join("×")} ${unit}` : "";
}
