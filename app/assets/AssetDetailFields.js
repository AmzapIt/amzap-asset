"use client";

import { useState } from "react";
import { DETAIL_FIELDS, DIMENSION_LABELS, DIMENSION_UNITS, formatDimensions, parseDimensions } from "@/lib/asset-categories";

// ตัวเลขบวก ทศนิยมได้จุดเดียว
const cleanNumber = (value) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 8);

// ขนาด: กว้าง × ลึก × สูง + หน่วย · ส่งออกเป็นข้อความ "120×60×75 ซม."
// ค่าเดิมที่แยกช่องไม่ได้ (เช่น "ใหญ่") แสดงเป็นข้อความเดิม จนกว่าจะกดเปลี่ยนเป็นแบบแยกช่อง
function DimensionsInput({ label, value, onChange, inputClass, labelSuffix = "" }) {
  const current = value ?? "";
  const [synced, setSynced] = useState(current);
  const [draft, setDraft] = useState(() => parseDimensions(current));
  // ค่าเปลี่ยนจากข้างนอก (เช่น ล้างฟอร์ม เปลี่ยนประเภท) → แยกช่องใหม่
  if (current !== synced) {
    setSynced(current);
    setDraft(parseDimensions(current));
  }

  const emit = (next) => {
    const textValue = formatDimensions(next);
    setDraft(next);
    setSynced(textValue);
    onChange(textValue);
  };

  if (!draft) {
    return (
      <div>
        <span className="mb-2 block font-medium">{label}</span>
        <input value={current} maxLength={200} className={inputClass}
          onChange={(event) => { setSynced(event.target.value); onChange(event.target.value); }} />
        <button type="button" onClick={() => emit(parseDimensions(""))}
          className="mt-1 text-sm text-blue-700 underline hover:text-blue-900">
          กรอกใหม่แบบแยกช่อง กว้าง × ลึก × สูง
        </button>
      </div>
    );
  }

  return (
    <fieldset>
      <legend className="mb-2 block font-medium">{label}</legend>
      {/* กว้าง × ลึก × สูง แบ่งความกว้างเท่ากัน · หน่วยกว้างคงที่ */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)_5.5rem] items-center gap-1.5">
        {DIMENSION_LABELS.flatMap((partLabel, index) => [
          index > 0 && <span key={`x${index}`} aria-hidden="true" className="text-slate-400">×</span>,
          <input key={partLabel} inputMode="decimal" placeholder={partLabel} aria-label={`${label} ${partLabel}${labelSuffix ? ` ${labelSuffix}` : ""}`}
            value={draft.parts[index]} className={`${inputClass} min-w-0 px-1 text-center`}
            onChange={(event) => {
              const parts = [...draft.parts];
              parts[index] = cleanNumber(event.target.value);
              emit({ ...draft, parts });
            }} />,
        ].filter(Boolean))}
        <select aria-label={`หน่วยของ${label}${labelSuffix ? ` ${labelSuffix}` : ""}`} value={draft.unit} className={`${inputClass} min-w-0 px-2`}
          onChange={(event) => emit({ ...draft, unit: event.target.value })}>
          {DIMENSION_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </select>
      </div>
      <span className="mt-1 block text-xs text-slate-500">เว้นช่องที่ไม่มีได้ เช่น กรอกแค่กว้างกับลึก</span>
    </fieldset>
  );
}

// ช่องรายละเอียดเฉพาะของ Asset ที่ไม่ใช่หมวด IT (เช่น ขนาด วัสดุ ทะเบียนรถ)
// fields มาจาก typeLayout(type).fields · ค่าเก็บใน details (object) แยกจากช่องหลัก
// title/hint/actions/className ใช้ตอนแสดงเป็นการ์ดรายชิ้น (หน้ารับเข้า) · labelPrefix แยกชื่อช่องของแต่ละชิ้นสำหรับโปรแกรมอ่านหน้าจอ
export default function AssetDetailFields({
  fields, details, onChange, inputClass,
  title = "รายละเอียดเฉพาะ", hint = "ช่องตามประเภทที่เลือก ไม่บังคับกรอก", actions = null, labelPrefix = "",
  className = "rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-6",
}) {
  if (!fields?.length) return null;
  return (
    <section className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-gray-800">{title}</h2>
        {actions}
      </div>
      {hint && <p className="mt-1 text-sm text-gray-500">{hint}</p>}
      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
        {fields.map((key) => {
          const field = DETAIL_FIELDS[key];
          if (!field) return null;
          if (field.type === "dimensions") {
            return (
              <DimensionsInput key={key} label={field.label} labelSuffix={labelPrefix} value={details?.[key]} inputClass={inputClass}
                onChange={(next) => onChange({ ...details, [key]: next })} />
            );
          }
          return (
            <label key={key} className="block">
              <span className="mb-2 block font-medium">{field.label}{labelPrefix && <span className="sr-only"> {labelPrefix}</span>}</span>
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
