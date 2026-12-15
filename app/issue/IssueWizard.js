"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import EmployeePicker from "@/app/components/EmployeePicker";
import StockPicker from "@/app/components/StockPicker";
import { ADVANCE_ISSUE_DAYS, daysBetween, latestIssueDate } from "@/lib/issue-dates";
import { assetCodeAliases } from "@/lib/stock-search";
import { formatUserDisplayName } from "@/lib/user-display";

// จ่ายของ 3 ขั้น: ① จ่ายอะไร → ② ให้ใคร → ③ ตรวจแล้วบันทึก
// บันทึกครั้งเดียวผ่าน POST /api/assets/issue (ทั้งชุดสำเร็จหรือไม่บันทึกเลย)

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const STEPS = ["จ่ายอะไร", "ให้ใคร", "ตรวจแล้วบันทึก"];
const MAX_EMPLOYEE = 7;
const MAX_SHARED = 50;

const brandModel = (brand, model) => (brand && model && model.toLocaleLowerCase().startsWith(brand.toLocaleLowerCase()) ? model : [brand, model].filter(Boolean).join(" "));
const serialNote = (serial) => (serial && serial !== "-" ? `S/N …${String(serial).slice(-4)}` : "");
const searchText = (...values) => values.filter(Boolean).join(" ").toLocaleLowerCase();
const showDate = (value) => (value ? value.split("-").reverse().join("/") : "–");

export default function IssueWizard({ assets, users, locations, departments, today, initialAssetIds = [] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [selectedIds, setSelectedIds] = useState(initialAssetIds);
  const [target, setTarget] = useState("employee");
  const [userId, setUserId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  const selected = selectedIds.map((id) => assets.find((asset) => asset.id === id)).filter(Boolean);
  const employee = users.find((user) => user.id === userId);
  const place = locations.find((location) => location.id === locationId);
  const department = departments.find((row) => row.id === departmentId);
  const max = target === "shared" ? MAX_SHARED : MAX_EMPLOYEE;
  const latest = latestIssueDate(today);

  const items = assets.filter((asset) => !selectedIds.includes(asset.id)).map((asset) => ({
    id: asset.id,
    group: [asset.category, asset.type].filter(Boolean).join(" · ") || "ไม่ระบุประเภท",
    title: asset.asset_code,
    detail: brandModel(asset.brand, asset.model) || asset.asset_name || "ไม่ระบุยี่ห้อ/รุ่น",
    note: [asset.stock_name, serialNote(asset.serial_number)].filter(Boolean).join(" · "),
    search: searchText(asset.asset_code, assetCodeAliases(asset.asset_code), asset.category, asset.type, asset.asset_name, asset.brand, asset.model, asset.serial_number, asset.stock_name),
  }));

  // เลือกพนักงานแล้ว: ใช้สถานที่ของพนักงานเป็นค่าเริ่มต้น (ถ้าไม่ใช่คลัง)
  function chooseEmployee(id) {
    setUserId(id);
    const user = users.find((row) => row.id === id);
    if (user?.location_id && locations.some((location) => location.id === user.location_id)) setLocationId(user.location_id);
  }

  function checkStep(index) {
    if (index === 0 && !selected.length) return "กรุณาเลือกของอย่างน้อย 1 ชิ้น";
    if (index === 1) {
      if (target === "employee" && !userId) return "กรุณาเลือกพนักงาน";
      if (selected.length > max) {
        return target === "employee"
          ? `จ่ายให้พนักงานได้ครั้งละไม่เกิน ${MAX_EMPLOYEE} ชิ้น (ใบรับมอบ 1 ใบ) กรุณานำออกบางชิ้น`
          : `จ่ายส่วนกลางได้ครั้งละไม่เกิน ${MAX_SHARED} ชิ้น`;
      }
      if (!locationId) return target === "employee" ? "กรุณาเลือกสถานที่ใช้งานของพนักงาน" : "กรุณาเลือกสถานที่ติดตั้ง";
      if (!date) return "กรุณาเลือกวันที่จ่าย";
      if (date > latest) return `วันที่จ่ายล่วงหน้าได้ไม่เกิน ${ADVANCE_ISSUE_DAYS} วัน`;
    }
    return "";
  }

  function goTo(next) {
    if (next > step) {
      const problem = checkStep(step);
      if (problem) { setMessage(problem); return; }
    }
    setMessage("");
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/assets/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target, assetIds: selectedIds, date, locationId, assignmentNotes: notes,
          ...(target === "employee" ? { assignedTo: userId } : { departmentId: departmentId || null }),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      setResult(data);
    } catch (error) {
      setMessage(error.message || "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  // จ่ายรายการต่อไป: ล้างฟอร์มแล้วโหลดรายการในคลังใหม่ (ของที่เพิ่งจ่ายจะหายไป)
  function issueAnother() {
    setResult(null);
    setSelectedIds([]);
    setNotes("");
    setStep(0);
    router.refresh();
  }

  if (result) {
    const ids = result.assignments.map((row) => row.asset_id).join(",");
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <p role="status" className="text-xl font-bold text-emerald-800">✓ จ่ายแล้ว {result.assignments.length} ชิ้น</p>
          <p className="mt-2 text-slate-700">
            {result.target === "employee" ? `ให้ ${formatUserDisplayName(employee)} · ใช้งานที่ ${result.placeLabel}` : `ส่วนกลาง · ${result.placeLabel}${department ? ` · ${department.name}` : ""}`}
          </p>
          <p className="mt-1 font-mono text-sm text-slate-600">{result.assignments.map((row) => row.asset_code).join(", ")}</p>
          {result.target === "employee" && (
            <p className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">ขั้นต่อไป: พิมพ์ใบรับมอบให้พนักงานเซ็น ระบบเลือกพนักงานและของให้แล้ว เลือกประเภทการรับมอบแล้วกดดูตัวอย่างหรือพิมพ์ได้เลย</p>
          )}
          <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap">
            {result.target === "employee" && (
              <Link href={`/reports/handover?${new URLSearchParams({ userId, assetIds: ids })}`} className="rounded-lg bg-slate-900 px-5 py-3 text-center font-medium text-white hover:bg-blue-900">🖨 พิมพ์ใบรับมอบ</Link>
            )}
            <button type="button" onClick={issueAnother} className="rounded-lg border border-slate-300 px-5 py-3 font-medium hover:bg-slate-50">จ่ายรายการต่อไป</button>
            {result.target === "employee"
              ? <Link href={`/users/${userId}`} className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">ดูของที่พนักงานถือ</Link>
              : <Link href={result.assignments.length === 1 ? `/assets/${result.assignments[0].asset_id}` : "/assets"} className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">ดูรายการ Asset</Link>}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">จ่ายของ</h1>
        <p className="mt-2 text-slate-500">จ่ายของจากคลังให้พนักงาน หรือติดตั้งเป็นของส่วนกลาง ไม่ต้องมีใบขอเบิก</p>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-sm" aria-label="ขั้นตอน">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined}
              className={`rounded-lg border px-3 py-2 ${index === step ? "border-blue-500 bg-blue-50 font-semibold text-blue-900" : index < step ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-500"}`}>
              <span className="mr-1">{index < step ? "✓" : index + 1}</span>{label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <section className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <StockPicker label="เลือกของจากคลัง (เลือกได้หลายชิ้น)" placeholder="พิมพ์รหัส เช่น nb18, ยี่ห้อ, รุ่น หรือ Serial"
              emptyText="ไม่มีของพร้อมจ่ายในคลัง" clearOnSelect items={items}
              onChange={(id) => setSelectedIds((previous) => (previous.includes(id) ? previous : [...previous, id]))} />
            <p className="text-sm text-slate-500">แสดงเฉพาะของสถานะ In Stock ที่อยู่ในคลัง · ของที่ใช้งานอยู่ต้องรับคืนก่อน</p>
            {selected.length > 0 && (
              <ul className="space-y-2">
                {selected.map((asset) => (
                  <li key={asset.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                    <span><strong className="font-mono">{asset.asset_code}</strong> · {brandModel(asset.brand, asset.model) || asset.asset_name} <span className="text-slate-500">· {asset.stock_name}</span></span>
                    <button type="button" onClick={() => setSelectedIds((previous) => previous.filter((id) => id !== asset.id))} className="text-red-700 hover:underline">นำออก</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm font-medium">เลือกแล้ว {selected.length} ชิ้น</p>
          </section>
        )}

        {step === 1 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="sr-only">ให้ใคร</legend>
              {[
                ["employee", "ให้พนักงาน", `พนักงานถือครอง พิมพ์ใบรับมอบให้เซ็น (ไม่เกิน ${MAX_EMPLOYEE} ชิ้นต่อใบ)`],
                ["shared", "ส่วนกลาง", "ติดตั้งประจำที่ เช่น ห้องประชุม ไลน์ผลิต ไม่มีผู้ถือ"],
              ].map(([value, label, hint]) => (
                <label key={value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${target === value ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
                  <input type="radio" name="target" value={value} checked={target === value} onChange={() => setTarget(value)} className="mt-1" />
                  <span><span className="block font-medium">{label}</span><span className="block text-sm text-slate-500">{hint}</span></span>
                </label>
              ))}
            </fieldset>

            <div className="grid gap-5 md:grid-cols-2">
              {target === "employee" ? (
                <div className="md:col-span-2">
                  <EmployeePicker label="พนักงาน *" users={users} value={userId} onChange={chooseEmployee} required />
                  {employee && <p className="mt-1 text-sm text-slate-500">{[employee.employee_code, employee.position, employee.department_name, employee.location_name].filter(Boolean).join(" · ")}</p>}
                </div>
              ) : (
                <label className="block text-sm font-medium">แผนกที่ดูแล
                  <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className={inputClass}>
                    <option value="">ไม่ระบุ</option>
                    {departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </select>
                </label>
              )}
              <label className="block text-sm font-medium">{target === "employee" ? "สถานที่ใช้งาน *" : "สถานที่ติดตั้ง *"}
                <select value={locationId} onChange={(event) => setLocationId(event.target.value)} className={inputClass}>
                  <option value="">-- เลือกสถานที่ --</option>
                  {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </select>
                {target === "employee" && <span className="mt-1 block text-xs font-normal text-slate-500">ตั้งตามสถานที่ของพนักงานให้แล้ว เปลี่ยนได้</span>}
              </label>
              <label className="block text-sm font-medium">วันที่จ่าย *
                <input type="date" value={date} max={latest} onChange={(event) => setDate(event.target.value)} className={inputClass} />
                <span className="mt-1 block text-xs font-normal text-slate-500">วันที่ได้รับของจริง · ล่วงหน้าได้ไม่เกิน {ADVANCE_ISSUE_DAYS} วัน</span>
              </label>
              <label className="block text-sm font-medium md:col-span-2">หมายเหตุ
                <textarea rows={2} value={notes} maxLength={2000} onChange={(event) => setNotes(event.target.value)} className={inputClass} />
              </label>
            </div>
            {selected.length > max && (
              <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                เลือกไว้ {selected.length} ชิ้น เกินที่จ่าย{target === "employee" ? "ให้พนักงาน" : "ส่วนกลาง"}ได้ต่อครั้ง ({max} ชิ้น) กลับไปขั้นที่ 1 เพื่อนำออก
              </p>
            )}
          </section>
        )}

        {step === 2 && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["ให้", target === "employee" ? formatUserDisplayName(employee) : `ส่วนกลาง${department ? ` · ${department.name}` : ""}`],
                ["สถานที่", place?.name ?? "-"],
                ["วันที่จ่าย", `${showDate(date)}${date > today ? ` (ล่วงหน้า ${daysBetween(today, date)} วัน)` : date < today ? ` (ย้อนหลัง ${daysBetween(date, today)} วัน)` : ""}`],
                ["จำนวน", `${selected.length} ชิ้น`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-slate-500">{label}</dt>
                  <dd className="mt-1 font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {selected.map((asset) => (
                <li key={asset.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span><strong className="font-mono">{asset.asset_code}</strong> · {brandModel(asset.brand, asset.model) || asset.asset_name}</span>
                  <span className="text-slate-500">จาก {asset.stock_name}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              บันทึกทั้งชุดในครั้งเดียว ถ้ามีชิ้นใดไม่ผ่าน ระบบจะไม่บันทึกเลยสักชิ้น
              {target === "employee" ? " · บันทึกแล้วพิมพ์ใบรับมอบให้พนักงานเซ็นได้ทันที" : ""}
            </p>
          </section>
        )}

        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {message && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{message}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {step === 0
              ? <Link href="/" className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50">ยกเลิก</Link>
              : <button type="button" onClick={() => goTo(step - 1)} disabled={saving} className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50">← ย้อนกลับ</button>}
            {step < 2
              ? <button type="button" onClick={() => goTo(step + 1)} className="rounded-lg bg-slate-900 px-6 py-3 font-medium text-white hover:bg-blue-900">ถัดไป →</button>
              : <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                {saving ? "กำลังบันทึก…" : `✓ บันทึกจ่าย ${selected.length} ชิ้น`}
              </button>}
          </div>
        </div>
      </div>
    </main>
  );
}
