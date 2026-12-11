// จำเส้นทางการเปิดหน้าในแท็บนี้ (sessionStorage) เพื่อให้ปุ่ม "← กลับ" รู้ว่ามาจากหน้าไหน
// แต่ละรายการ: { path, search, label, aligned }
// aligned=true แปลว่าหน้าก่อนหน้าใน stack คือหน้าก่อนหน้าในประวัติเบราว์เซอร์จริง
// จึงใช้ router.back() ได้ (ได้ตำแหน่งเลื่อนเดิมคืน) ถ้าไม่ตรงให้กดลิงก์ไปหน้านั้นแทน
export const NAV_STACK_KEY = "amzap:nav-stack:v1";
export const NAV_STACK_EVENT = "amzap-nav-stack";
const MAX_ENTRIES = 30;
const MAX_LABEL = 28;

const FALLBACK_LABELS = {
  "/": "Dashboard",
  "/assets": "Assets",
  "/users": "Users",
  "/labels": "ติดสติ๊กเกอร์",
  "/asset-counts": "ตรวจนับ Asset",
  "/reports": "รายงาน",
  "/settings": "ตั้งค่า",
  "/accessories": "Accessories",
  "/licenses": "Licenses",
  "/consumables": "Consumables",
  "/it-follow-up": "งานที่ต้องติดตาม",
};

export function parseNavStack(raw) {
  try {
    const value = JSON.parse(raw || "[]");
    return Array.isArray(value) ? value.filter((entry) => entry && typeof entry.path === "string") : [];
  } catch {
    return [];
  }
}

// ชื่อหน้าจากหัวข้อ h1 ของหน้า ถ้าไม่มีใช้ชื่อตามเมนู
export function pageLabel(headingText, path) {
  const text = String(headingText || "").replace(/\s+/g, " ").trim();
  if (text) return text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text;
  if (FALLBACK_LABELS[path]) return FALLBACK_LABELS[path];
  const section = `/${path.split("/")[1] || ""}`;
  return FALLBACK_LABELS[section] || "หน้าก่อน";
}

// เปิดหน้าใหม่ (entry) · popped=true เมื่อเกิดจากปุ่ม Back/Forward ของเบราว์เซอร์
export function nextNavStack(stack, entry, { popped = false } = {}) {
  const top = stack.at(-1);
  // โหลดหน้าเดิมซ้ำ หรือเปลี่ยนแค่ query
  if (top?.path === entry.path) return [...stack.slice(0, -1), { ...top, search: entry.search }];
  const previous = stack.at(-2);
  if (previous?.path === entry.path) {
    // กลับไปหน้าก่อนหน้า: ถ้ากด Back จริง ประวัติเบราว์เซอร์ยังตรง
    // ถ้ากดลิงก์ไปหน้าเดิม (เช่นบันทึกแล้วกลับหน้า Detail) ประวัติเบราว์เซอร์ไม่ตรงแล้ว
    return [...stack.slice(0, -2), { ...previous, search: entry.search, aligned: popped ? previous.aligned : false }];
  }
  return [...stack, { path: entry.path, search: entry.search || "", label: "", aligned: true }].slice(-MAX_ENTRIES);
}

// ปลายทางของปุ่มกลับ · null = ไม่รู้ว่ามาจากไหน (เปิดตรงจากลิงก์) ให้ใช้ค่าเริ่มต้นของหน้า
export function backTarget(stack, path) {
  const top = stack.at(-1);
  const previous = stack.at(-2);
  if (top?.path !== path || !previous) return null;
  return {
    href: `${previous.path}${previous.search || ""}`,
    label: previous.label || pageLabel("", previous.path),
    useHistory: top.aligned !== false,
  };
}
