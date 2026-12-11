// หน้า "ติดสติ๊กเกอร์": รายการเครื่องที่ต้องพิมพ์ป้ายด้วยเครื่องพิมพ์ label (Brother PT-D200 พิมพ์จากคีย์บอร์ดในตัว)
// ใช้ได้ทั้ง browser และ test

const RETIRED = new Set(["Retired", "Disposed", "Lost"]);

// แบ่งรหัสเป็นช่วง ให้อ่านแล้วกดตามบนเครื่องพิมพ์ได้ง่าย: AMZAP26-NB-018 → ["AMZAP26", "NB", "018"]
export function codeParts(code) {
  return String(code ?? "").split("-").filter(Boolean);
}

export function labelDone(asset) {
  return Number(asset.print_count) > 0;
}

// labelFilter: "todo" = ยังไม่ติด · "done" = ติดแล้ว · "all"
// status: "" = ทุกสถานะ · "__active__" = ไม่รวมเครื่องที่เลิกใช้/ตัดจำหน่าย/สูญหาย
export function filterLabelAssets(assets, { search = "", type = "", location = "", status = "__active__", labelFilter = "todo", onlyIds = null } = {}) {
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const ids = onlyIds?.length ? new Set(onlyIds) : null;
  return assets.filter((asset) => {
    if (ids && !ids.has(asset.id)) return false;
    if (type && asset.asset_type !== type) return false;
    if (location && asset.location !== location) return false;
    if (status === "__active__" ? RETIRED.has(asset.status) : status && asset.status !== status) return false;
    if (labelFilter === "todo" && labelDone(asset)) return false;
    if (labelFilter === "done" && !labelDone(asset)) return false;
    if (!terms.length) return true;
    const text = [asset.asset_code, asset.asset_name, asset.brand, asset.model, asset.serial_number, asset.holder_name, asset.location]
      .join(" ").toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

// จัดกลุ่มตามสถานที่ แล้วตามผู้ถือ เพื่อเดินติดทีละโต๊ะ · เรียงชื่อภาษาไทย ไม่ระบุไว้ท้าย
export function groupLabelAssets(assets) {
  const compare = (a, b) => (a === null) - (b === null) || String(a).localeCompare(String(b), "th");
  const byLocation = new Map();
  for (const asset of assets) {
    const location = asset.location || null;
    const holder = asset.holder_name || null;
    if (!byLocation.has(location)) byLocation.set(location, new Map());
    const holders = byLocation.get(location);
    if (!holders.has(holder)) holders.set(holder, []);
    holders.get(holder).push(asset);
  }
  return [...byLocation].sort(([a], [b]) => compare(a, b)).map(([location, holders]) => ({
    location,
    count: [...holders.values()].reduce((sum, list) => sum + list.length, 0),
    holders: [...holders].sort(([a], [b]) => compare(a, b)).map(([holder, list]) => ({
      holder,
      assets: [...list].sort((a, b) => a.asset_code.localeCompare(b.asset_code, "en", { numeric: true })),
    })),
  }));
}
