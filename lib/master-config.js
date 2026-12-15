// =========================================================
// Master Data Configuration
//
// ใช้เป็น Allowlist ของ Master ที่ระบบอนุญาต
// ไม่รับชื่อ table จาก client โดยตรง
// =========================================================

export const masterConfig = {
  departments: {
    label: "Departments",
    title: "แผนก",
    fieldLabels: { name: "ชื่อแผนก", department_code: "รหัสแผนก" },

    fields: {
      name: 150,
      department_code: 50,
    },

    listFields: [
      { key: "department_code", label: "รหัส" },
      { key: "name", label: "ชื่อแผนก" },
    ],
  },

  locations: {
    label: "Locations",
    title: "สถานที่",
    fieldLabels: { name: "ชื่อสถานที่", building: "อาคาร", floor: "ชั้น", room: "ห้อง", description: "รายละเอียด" },

    fields: {
      name: 150,
      building: 100,
      floor: 50,
      room: 100,
      description: 10000,
    },

    listFields: [
      { key: "name", label: "สถานที่" },
      // เป็นคลัง (migration 045) แก้จาก checkbox แยก
      { key: "is_stock", label: "คลัง" },
      { key: "building", label: "อาคาร" },
      { key: "floor", label: "ชั้น" },
      { key: "room", label: "ห้อง" },
    ],
  },

  vendors: {
    label: "Vendors",
    title: "ผู้จำหน่าย",
    fieldLabels: { name: "ชื่อผู้จำหน่าย", contact_name: "ผู้ติดต่อ", phone: "โทรศัพท์", email: "อีเมล", address: "ที่อยู่", notes: "หมายเหตุ" },

    fields: {
      name: 200,
      contact_name: 200,
      phone: 50,
      email: 255,
      address: 10000,
      notes: 10000,
    },

    listFields: [
      { key: "name", label: "ผู้จำหน่าย" },
      { key: "contact_name", label: "ผู้ติดต่อ" },
      { key: "phone", label: "โทรศัพท์" },
      { key: "email", label: "อีเมล" },
    ],
  },

  // =======================================================
  // Asset Types
  //
  // prefix ใช้สร้าง Asset Code
  // เช่น:
  // Notebook -> NB
  // Monitor  -> MON
  // =======================================================
  // =======================================================
  // หมวด Asset (migration 044)
  // form_type แก้จาก select แยก: it = ฟอร์ม IT · general = ฟอร์มทั่วไป
  // =======================================================
  asset_categories: {
    label: "Asset Categories",
    title: "หมวด Asset",
    fieldLabels: { name: "ชื่อหมวด" },

    fields: {
      name: 150,
    },

    listFields: [
      { key: "name", label: "หมวด" },
      { key: "form_type", label: "แบบฟอร์ม" },
      { key: "default_stock_name", label: "คลังเริ่มต้น" },
    ],
  },

  asset_types: {
    label: "Asset Types",
    title: "ประเภท Asset",
    fieldLabels: { name: "ชื่อประเภท", prefix: "Prefix (ใช้ในรหัส Asset)" },

    fields: {
      name: 150,
      prefix: 10,
    },

    listFields: [
      { key: "name", label: "ประเภท Asset" },
      { key: "prefix", label: "Prefix" },
      // หมวด (migration 044) แก้จาก select แยก ไม่อยู่ใน fields
      { key: "category_name", label: "หมวด" },
    ],
  },

  // =======================================================
  // Accessories ที่ไม่ต้องมี Asset Code
  // =======================================================

  accessory_types: {
    label: "Accessory Types",
    title: "ประเภท Accessory",
    fieldLabels: { name: "ชื่อประเภท" },

    fields: {
      name: 150,
    },

    listFields: [
      {
        key: "name",
        label: "ประเภท Accessory",
      },
    ],
  },
};

// ลำดับเมนู Master Data ใน Settings (รวม asset_subtypes ที่มีหน้าจัดการของตัวเอง)
// อยู่ไฟล์นี้เพื่อให้ทั้ง server page และ client component ใช้ร่วมกันได้
export const MASTER_KINDS = [
  ["departments", "แผนก"],
  ["locations", "สถานที่"],
  ["vendors", "ผู้จำหน่าย"],
  ["asset_categories", "หมวด Asset"],
  ["asset_types", "ประเภท Asset"],
  ["asset_subtypes", "ประเภทย่อย Asset"],
  ["accessory_types", "ประเภท Accessory"],
];
