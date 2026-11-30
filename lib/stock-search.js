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
