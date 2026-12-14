"use client";

import { DETAIL_FIELDS } from "@/lib/asset-categories";

// ช่องรายละเอียดเฉพาะของ Asset ที่ไม่ใช่หมวด IT (เช่น ขนาด วัสดุ ทะเบียนรถ)
// fields มาจาก typeLayout(type).fields · ค่าเก็บใน details (object) แยกจากช่องหลัก
export default function AssetDetailFields({ fields, details, onChange, inputClass }) {
  if (!fields?.length) return null;
  return (
    <section className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-xl font-semibold text-gray-800">รายละเอียดเฉพาะ</h2>
      <p className="mt-1 text-sm text-gray-500">ช่องตามประเภทที่เลือก ไม่บังคับกรอก</p>
      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
        {fields.map((key) => {
          const field = DETAIL_FIELDS[key];
          if (!field) return null;
          return (
            <label key={key} className="block">
              <span className="mb-2 block font-medium">{field.label}</span>
              <input
                type={field.type === "date" ? "date" : "text"}
                inputMode={field.type === "year" ? "numeric" : undefined}
                maxLength={field.type === "year" ? 4 : 200}
                placeholder={field.placeholder}
                value={details?.[key] ?? ""}
                onChange={(event) => onChange({ ...details, [key]: event.target.value })}
                className={inputClass}
              />
            </label>
          );
        })}
      </div>
    </section>
  );
}
