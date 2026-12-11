// ค้นหาและจัดกลุ่มรายการในคลังสำหรับ StockPicker · ใช้ได้ทั้ง browser และ server

// ค้นหาได้หลายคำ ทุกคำต้องพบใน search ของรายการ
export function filterStockItems(items, text) {
  const terms = String(text || "").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter((item) => terms.every((term) => item.search.includes(term)));
}

// จัดกลุ่มตาม group (เรียงชื่อกลุ่ม) โดยคงลำดับรายการเดิมในกลุ่ม
export function groupStockItems(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, "th")).map(([group, members]) => ({ group, items: members }));
}

// คำค้นเพิ่มจากรหัส Asset ให้พิมพ์สั้น ๆ ได้ เช่น AMZAP26-NB-018 → "nb018 nb18 nb-18"
// (พิมพ์ "nb 18" ก็เจออยู่แล้ว เพราะค้นทีละคำ)
export function assetCodeAliases(code) {
  const match = /^[A-Z0-9]+-([A-Z]+)-0*(\d+)$/i.exec(String(code ?? "").trim());
  if (!match) return "";
  const prefix = match[1].toLowerCase();
  const number = match[2];
  const padded = number.padStart(3, "0");
  return [...new Set([`${prefix}${padded}`, `${prefix}${number}`, `${prefix}-${number}`])].join(" ");
}
