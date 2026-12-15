import { query } from "./db.js";
import { masterConfig } from "./master-config.js";
import { isValidFormType } from "./asset-categories.js";

// =========================================================
// Save Master Data
// =========================================================
export async function saveMaster(kind, body) {
  const config = masterConfig[kind];

  // ตรวจว่า Master ที่ส่งมาอยู่ใน Allowlist จริง
  if (!config || !body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Invalid master data");
  }

  const columns = Object.keys(config.fields);

  // =======================================================
  // Validate field
  // =======================================================
  const values = columns.map((key) => {
    const value = body[key];

    if (
      value != null &&
      (typeof value !== "string" || value.length > config.fields[key])
    ) {
      throw new Error(`Invalid ${key}`);
    }

    let cleanedValue = value?.trim() || null;

    // Asset Type Prefix เก็บเป็นตัวใหญ่เสมอ
    if (kind === "asset_types" && key === "prefix" && cleanedValue) {
      cleanedValue = cleanedValue.toUpperCase();
    }

    return cleanedValue;
  });

  // field แรกของทุก Master คือ name
  if (!values[0]) {
    throw new Error("Name is required");
  }

  // =======================================================
  // Vendor email validation
  // =======================================================
  if (
    kind === "vendors" &&
    body.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
  ) {
    throw new Error("Invalid email");
  }

  // =======================================================
  // Asset Type Prefix Validation
  //
  // ต้องตรงกับ constraint ของ PostgreSQL:
  // ^[A-Z0-9]{2,10}$
  //
  // ตัวอย่างที่ผ่าน:
  // NB
  // MON
  // DES
  // AP
  // NAS
  // =======================================================
if (kind === "asset_types") {
  // Normalize ให้เป็นตัวใหญ่ก่อน validate
  const prefix = body.prefix
    ?.trim()
    .toUpperCase();

  if (!prefix) {
    throw new Error("Prefix is required");
  }

  if (!/^[A-Z0-9]{2,10}$/.test(prefix)) {
    throw new Error(
      "Prefix ต้องเป็น A-Z หรือ 0-9 จำนวน 2-10 ตัว เช่น NB, MON, DES"
    );
  }
}


  // =======================================================
  // Active / Inactive
  // =======================================================
  if (typeof body.is_active !== "boolean") {
    throw new Error("Active status is required");
  }

  columns.push("is_active");
  values.push(body.is_active);

  // หมวดของ Asset Type ต้องเลือกจาก Master หมวด Asset (migration 044)
  // หมวดที่ปิดใช้งานเลือกใหม่ไม่ได้ แต่ประเภทที่อยู่ในหมวดนั้นอยู่แล้วบันทึกต่อได้
  if (kind === "asset_types") {
    const categoryId = body.category_id == null ? "" : String(body.category_id);
    if (!/^[1-9]\d{0,18}$/.test(categoryId)) throw new Error("กรุณาเลือกหมวด");
    const category = await query("SELECT is_active FROM public.asset_categories WHERE id=$1", [categoryId]);
    if (!category.rowCount) throw new Error("ไม่พบหมวดที่เลือก");
    if (!category.rows[0].is_active) {
      const current = body.id
        ? await query("SELECT 1 FROM public.asset_types WHERE id=$1 AND category_id=$2", [String(body.id), categoryId])
        : { rowCount: 0 };
      if (!current.rowCount) throw new Error("หมวดที่เลือกถูกปิดใช้งาน");
    }
    columns.push("category_id");
    values.push(categoryId);
  }

  // แบบฟอร์มของหมวด: it / general
  if (kind === "asset_categories") {
    const formType = body.form_type ?? "general";
    if (!isValidFormType(formType)) throw new Error("แบบฟอร์มไม่ถูกต้อง");
    columns.push("form_type");
    values.push(formType);

    // คลังเริ่มต้นตอนรับของเข้า (migration 045) · ว่าง = คลัง IT
    const stockId = body.default_stock_location_id == null || body.default_stock_location_id === ""
      ? null : String(body.default_stock_location_id);
    if (stockId !== null) {
      if (!/^[1-9]\d{0,18}$/.test(stockId)) throw new Error("คลังเริ่มต้นไม่ถูกต้อง");
      const stock = await query("SELECT 1 FROM public.locations WHERE id=$1 AND is_stock AND is_active", [stockId]);
      if (!stock.rowCount) throw new Error("คลังเริ่มต้นต้องเป็นสถานที่ที่ติ๊ก “เป็นคลัง” และเปิดใช้งาน");
    }
    columns.push("default_stock_location_id");
    values.push(stockId);
  }

  // =======================================================
  // สถานที่: ห้องอยู่ภายใต้สาขา (parent_id) ซ้อนได้ชั้นเดียว · ว่าง = เป็นสาขา
  // DB trigger ตรวจซ้ำ (migration 040)
  // =======================================================
  if (kind === "locations") {
    const parentId = body.parent_id == null || body.parent_id === "" ? null : String(body.parent_id);
    if (parentId !== null) {
      if (!/^[1-9]\d{0,18}$/.test(parentId) || parentId === String(body.id ?? "")) throw new Error("สาขาที่เลือกไม่ถูกต้อง");
      const parent = await query("SELECT parent_id, is_active FROM public.locations WHERE id=$1", [parentId]);
      if (!parent.rowCount || parent.rows[0].parent_id != null) throw new Error("เลือกได้เฉพาะสาขา (สถานที่ที่ไม่ใช่ห้อง)");
      if (!parent.rows[0].is_active) throw new Error("สาขาที่เลือกถูกปิดใช้งาน");
      if (body.id) {
        const itStock = await query("SELECT 1 FROM public.asset_inventory_settings WHERE it_stock_location_id=$1", [body.id]);
        if (itStock.rowCount) throw new Error("คลัง IT ต้องเป็นสถานที่หลัก ไม่ใช่ห้องของสาขา");
      }
    }
    columns.push("parent_id");
    values.push(parentId);

    // เป็นคลัง (migration 045): เก็บของสถานะ In Stock และมอบหมาย/รับคืนได้
    if (body.is_stock != null && typeof body.is_stock !== "boolean") throw new Error("ค่าเป็นคลังไม่ถูกต้อง");
    const isStock = body.is_stock === true;
    if (body.id && !isStock && /^[1-9]\d{0,18}$/.test(String(body.id))) {
      const itStock = await query("SELECT 1 FROM public.asset_inventory_settings WHERE it_stock_location_id=$1", [String(body.id)]);
      if (itStock.rowCount) throw new Error("คลัง IT ต้องเป็นคลังเสมอ");
      const held = await query(
        "SELECT count(*)::int AS n FROM public.assets WHERE location_id=$1 AND status IN ('In Stock','Repair')",
        [String(body.id)],
      );
      if (held.rows[0].n) throw new Error(`ยังมีของในคลังนี้ ${held.rows[0].n} ชิ้น ย้ายออกก่อนจึงเลิกเป็นคลังได้`);
      const usedAsDefault = await query("SELECT name FROM public.asset_categories WHERE default_stock_location_id=$1", [String(body.id)]);
      if (usedAsDefault.rowCount) throw new Error(`เป็นคลังเริ่มต้นของหมวด ${usedAsDefault.rows.map((row) => row.name).join(", ")} อยู่ เปลี่ยนที่หมวดก่อน`);
    }
    columns.push("is_stock");
    values.push(isStock);
  }

  // =======================================================
  // Validate ID ตอน Edit
  // =======================================================
  if (
    body.id != null &&
    (typeof body.id !== "string" || !/^[1-9]\d{0,18}$/.test(body.id))
  ) {
    throw new Error("Invalid ID");
  }

  if (kind === "locations" && body.id && !body.is_active) {
    const itStock = await query(
      "SELECT 1 FROM public.asset_inventory_settings WHERE it_stock_location_id=$1",
      [body.id],
    );
    if (itStock.rowCount) {
      throw new Error("คลัง IT ต้องเปิดใช้งานเพื่อรับคืนและมอบหมาย Asset");
    }
  }

  // =======================================================
  // UPDATE
  // =======================================================
  if (body.id) {
    return query(
      `
        UPDATE public.${kind}
        SET ${columns
          .map((column, index) => `${column}=$${index + 1}`)
          .join(",")}
        WHERE id=$${values.length + 1}
        RETURNING *
      `,
      [...values, body.id],
    );
  }

  // =======================================================
  // INSERT
  // =======================================================
  return query(
    `
      INSERT INTO public.${kind}
      (${columns.join(",")})
      VALUES
      (${values.map((_, index) => `$${index + 1}`).join(",")})
      RETURNING *
    `,
    values,
  );
}

// =========================================================
// Validate Lookup ที่ Asset ใช้งาน
//
// Master ที่ Inactive:
// - ห้ามเลือกใหม่
// - แต่ Asset เดิมยังเก็บค่าเดิมไว้ได้
// =========================================================
export async function validateAssetLookups(body, assetId = null) {
  const mappings = {
    department: ["departments", "owning_department_id"],

    location: ["locations", "location_id"],

    vendor: ["vendors", "vendor_id"],
  };

  for (const [field, [table, column]] of Object.entries(mappings)) {
    const value = body[field];

    if (value == null || value === "") {
      continue;
    }

    if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) {
      throw new Error(`Invalid ${field}`);
    }

    const found = await query(
      `
        SELECT id
        FROM public.${table}
        WHERE id=$1
          AND (
            is_active
            OR EXISTS (
              SELECT 1
              FROM public.assets
              WHERE id=$2
                AND ${column}=$1
            )
          )
      `,
      [value, assetId],
    );

    if (!found.rowCount) {
      throw new Error(`Invalid or inactive ${field}`);
    }
  }
}
