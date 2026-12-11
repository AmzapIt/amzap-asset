// ตัวกรองสถานที่ในหน้า Export Asset (ใช้ได้ทั้งฝั่ง client และ test)
// ค่า filter: "" = ทุกสถานที่ · "none" = ไม่ระบุ · "site:<id>" = สถานที่หลักรวมทุกห้อง · "room:<id>" = เฉพาะห้อง

const byName = (a, b) => a.name.localeCompare(b.name, "th");

// สร้างตัวเลือกจาก Asset ที่มีอยู่จริง เรียงสถานที่หลัก แล้วตามด้วยห้องข้างใน
export function locationFilterOptions(assets) {
  const sites = new Map();
  let unassigned = 0;
  for (const asset of assets) {
    if (!asset.location_id) { unassigned += 1; continue; }
    const site = sites.get(asset.location_site_id)
      ?? { id: asset.location_site_id, name: asset.location_site_name || "-", count: 0, rooms: new Map() };
    site.count += 1;
    if (asset.location_room_name) {
      const room = site.rooms.get(asset.location_id) ?? { id: asset.location_id, name: asset.location_room_name, count: 0 };
      room.count += 1;
      site.rooms.set(asset.location_id, room);
    }
    sites.set(site.id, site);
  }
  const options = [];
  for (const site of [...sites.values()].sort(byName)) {
    const rooms = [...site.rooms.values()].sort(byName);
    options.push({ value: `site:${site.id}`, label: `${site.name}${rooms.length ? " (รวมทุกห้อง)" : ""} · ${site.count}` });
    for (const room of rooms) options.push({ value: `room:${room.id}`, label: `   └ ${room.name} · ${room.count}` });
  }
  if (unassigned) options.push({ value: "none", label: `ไม่ระบุสถานที่ · ${unassigned}` });
  return options;
}

export function matchesLocation(asset, filter) {
  if (!filter) return true;
  if (filter === "none") return !asset.location_id;
  const [kind, id] = filter.split(":");
  if (kind === "site") return asset.location_site_id === id;
  if (kind === "room") return asset.location_id === id;
  return true;
}
