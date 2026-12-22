"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AssetSubtypeSelect from "@/app/assets/AssetSubtypeSelect";
import AssetDetailFields from "@/app/assets/AssetDetailFields";
import AssetPhotoField from "@/app/assets/AssetPhotoField";
import { assetCompanyOptions, buildAssetCodePreview, nextAssetCodeNumber } from "@/lib/asset-code";
import { typeLayout } from "@/lib/asset-categories";

// รับของเข้า 3 ขั้น: ① ของอะไร กี่ชิ้น → ② ไว้ที่ไหน → ③ ตรวจแล้วบันทึก
// บันทึกครั้งเดียวผ่าน POST /api/assets/receive (ทั้งชุดสำเร็จหรือไม่บันทึกเลย)

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100";
const STEPS = ["ของอะไร กี่ชิ้น", "ไว้ที่ไหน", "ตรวจแล้วบันทึก"];
const MAX_QUANTITY = 100;

const emptyForm = {
  registrationSiteId: "", typeId: "", subtypeId: "", assetName: "", brand: "", model: "",
  quantity: "1", startNumber: "", receivedDate: "", description: "", notes: "", details: {}, serials: [],
  purchaseDate: "", purchasePrice: "", vendorId: "", poNumber: "", invoiceNumber: "",
  warrantyStart: "", warrantyEnd: "", warrantyType: "", costCenter: "",
  placement: "stock", stockLocationId: "", installLocationId: "", responsibleDepartmentId: "",
  splitDepartments: false, departmentIds: [],
  // รายละเอียดเฉพาะรายชิ้น: เก็บเฉพาะช่องที่ต่างจากค่าด้านบน · ช่องที่ไม่ได้แก้จะตามค่าด้านบนเสมอ
  splitDetails: false, detailOverrides: [],
};

// เก็บเฉพาะช่องที่ต่างจากค่าด้านบน (ว่าง = ไม่มีค่า)
function detailDiff(next, base, fields) {
  const diff = {};
  for (const key of fields) {
    if ((next?.[key] ?? "") !== (base?.[key] ?? "")) diff[key] = next?.[key] ?? "";
  }
  return diff;
}

// เลข 3 หลักติดกันย่อเป็นช่วง เช่น [120,121,122,125] → "120–122, 125"
function numberRanges(numbers) {
  const ranges = [];
  for (const number of numbers) {
    const last = ranges.at(-1);
    if (last && number === last[1] + 1) last[1] = number;
    else ranges.push([number, number]);
  }
  const pad = (number) => String(number).padStart(3, "0");
  return ranges.map(([from, to]) => (from === to ? pad(from) : `${pad(from)}–${pad(to)}`)).join(", ");
}

async function loadJson(url, signal) {
  const response = await fetch(url, { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "โหลดข้อมูลไม่สำเร็จ");
  return data;
}

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="mb-2 block font-medium">{label}{required && <span className="text-red-600"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function Section({ title, children }) {
  return (
    <details className="rounded-xl border border-slate-200 bg-white">
      <summary className="cursor-pointer px-4 py-3 font-medium text-slate-800">{title} <span className="text-sm font-normal text-slate-500">(ไม่บังคับ)</span></summary>
      <div className="border-t border-slate-200 p-4">{children}</div>
    </details>
  );
}

export default function ReceivePage({ canPrintLabels = false, canIssue = false }) {
  const [lookups, setLookups] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [step, setStep] = useState(0);
  const [latest, setLatest] = useState({ key: "", number: null, error: "" });
  const [photo, setPhoto] = useState(null);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      loadJson("/api/asset-registration-sites", controller.signal),
      loadJson("/api/master/asset_types", controller.signal),
      loadJson("/api/master/asset_categories", controller.signal),
      loadJson("/api/master/locations", controller.signal),
      loadJson("/api/master/departments", controller.signal),
      loadJson("/api/master/vendors", controller.signal),
    ])
      .then(([sites, types, categories, locations, departments, vendors]) => setLookups({
        sites: sites.sites || [],
        types: (types.rows || []).filter((row) => row.is_active && row.category_is_active !== false),
        categories: categories.rows || [],
        locations: (locations.rows || []).filter((row) => row.is_active),
        departments: (departments.rows || []).filter((row) => row.is_active),
        vendors: (vendors.rows || []).filter((row) => row.is_active),
      }))
      .catch((error) => { if (error.name !== "AbortError") setLoadError(error.message); });
    return () => controller.abort();
  }, []);

  const set = (patch) => setForm((previous) => ({ ...previous, ...patch }));
  const change = (event) => set({ [event.target.name]: event.target.value });

  const type = lookups?.types.find((row) => String(row.id) === form.typeId) ?? null;
  const site = lookups?.sites.find((row) => String(row.id) === form.registrationSiteId) ?? null;
  const layout = typeLayout(type);
  const quantity = Number(form.quantity);
  const quantityValid = Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_QUANTITY;
  const stocks = useMemo(() => (lookups?.locations ?? []).filter((row) => row.is_stock), [lookups]);
  const places = useMemo(() => (lookups?.locations ?? []).filter((row) => !row.is_stock)
    .sort((a, b) => String(a.label ?? a.name).localeCompare(String(b.label ?? b.name), "th")), [lookups]);
  const itStock = stocks.find((row) => row.name === "คลัง IT") ?? stocks[0];

  // ประเภทจัดกลุ่มตามหมวด เรียงตามลำดับหมวดใน Master
  const typeGroups = useMemo(() => {
    const groups = new Map();
    for (const row of [...(lookups?.types ?? [])].sort((a, b) => Number(a.category_id) - Number(b.category_id) || Number(a.id) - Number(b.id))) {
      const key = String(row.category_id);
      if (!groups.has(key)) groups.set(key, { name: row.category_name, items: [] });
      groups.get(key).items.push(row);
    }
    return [...groups.values()];
  }, [lookups]);

  // เลือกประเภทแล้ว: ตั้งคลังเริ่มต้นตามหมวด · หมวด IT ต้องเก็บในคลัง
  function chooseType(typeId) {
    const next = lookups?.types.find((row) => String(row.id) === typeId);
    const category = lookups?.categories.find((row) => String(row.id) === String(next?.category_id));
    const defaultStock = category?.default_stock_location_id ?? itStock?.id ?? "";
    set({
      typeId, subtypeId: "", details: {}, detailOverrides: [], serials: [], startNumber: "",
      stockLocationId: defaultStock == null ? "" : String(defaultStock),
      ...(typeLayout(next).isIt ? { placement: "stock" } : {}),
    });
  }

  // เลขเริ่มต้น = เลขถัดจากล่าสุดของบริษัท + ประเภทนี้ (แก้เองได้ ระบบตรวจซ้ำตอนบันทึก)
  useEffect(() => {
    if (!form.registrationSiteId || !form.typeId) return undefined;
    const latestKey = `${form.registrationSiteId}:${form.typeId}`;
    const controller = new AbortController();
    loadJson(`/api/assets/latest-code?${new URLSearchParams({ registrationSiteId: form.registrationSiteId, assetTypeId: form.typeId })}`, controller.signal)
      .then((data) => {
        setLatest({ key: latestKey, number: data.latestNumber || null, error: "" });
        setForm((previous) => ({ ...previous, startNumber: nextAssetCodeNumber(data.latestNumber) }));
      })
      .catch((error) => { if (error.name !== "AbortError") setLatest({ key: latestKey, number: null, error: error.message }); });
    return () => controller.abort();
  }, [form.registrationSiteId, form.typeId]);

  const start = /^\d{3}$/.test(form.startNumber) ? Number(form.startNumber) : null;
  const lastNumber = start != null && quantityValid ? start + quantity - 1 : null;
  const firstCode = start != null ? buildAssetCodePreview(site?.site_code, type?.prefix, form.startNumber) : "---";
  const lastCode = lastNumber != null && lastNumber <= 999
    ? buildAssetCodePreview(site?.site_code, type?.prefix, String(lastNumber).padStart(3, "0")) : "---";
  const codeRange = quantity > 1 ? `${firstCode} ถึง ${lastCode}` : firstCode;
  const place = form.placement === "stock"
    ? stocks.find((row) => String(row.id) === form.stockLocationId)
    : places.find((row) => String(row.id) === form.installLocationId);
  const department = lookups?.departments.find((row) => String(row.id) === form.responsibleDepartmentId);
  const departmentName = (departmentId) => lookups?.departments.find((row) => String(row.id) === departmentId)?.name ?? "ไม่ระบุแผนก";
  // แยกแผนกรายชิ้นได้เมื่อใช้งานอยู่แล้วและรับมากกว่า 1 ชิ้น · ช่องที่ยังไม่เลือกเอง = แผนกด้านบน
  const splitDepartments = form.placement === "in_use" && form.splitDepartments && quantityValid && quantity > 1;
  const departmentIds = splitDepartments
    ? Array.from({ length: quantity }, (_, index) => form.departmentIds[index] ?? form.responsibleDepartmentId)
    : null;
  const departmentSummary = departmentIds && start != null
    ? [...departmentIds.reduce((groups, departmentId, index) => {
      groups.set(departmentId, [...(groups.get(departmentId) ?? []), start + index]);
      return groups;
    }, new Map())].map(([departmentId, numbers]) => `${departmentName(departmentId)}: ${numberRanges(numbers)} (${numbers.length} ชิ้น)`)
    : null;

  const pieceCode = (index) => (start != null
    ? buildAssetCodePreview(site?.site_code, type?.prefix, String(start + index).padStart(3, "0")) : `ชิ้นที่ ${index + 1}`);
  // แยกรายละเอียดเฉพาะรายชิ้นได้เมื่อประเภทมีช่องเฉพาะและรับมากกว่า 1 ชิ้น
  const canSplitDetails = !layout.isIt && layout.fields.length > 0 && quantityValid && quantity > 1;
  const splitDetails = canSplitDetails && form.splitDetails;
  const pieceDetails = splitDetails
    ? Array.from({ length: quantity }, (_, index) => ({ ...form.details, ...(form.detailOverrides[index] ?? {}) }))
    : null;
  const detailText = (details) => layout.fields.map((key) => details?.[key]?.trim()).filter(Boolean).join(" · ") || "ไม่ระบุ";
  const detailSummary = pieceDetails && start != null
    ? [...pieceDetails.reduce((groups, details, index) => {
      const key = detailText(details);
      groups.set(key, [...(groups.get(key) ?? []), start + index]);
      return groups;
    }, new Map())].map(([text, numbers]) => `${text}: ${numberRanges(numbers)} (${numbers.length} ชิ้น)`)
    : null;

  function setPieceOverride(index, override) {
    const next = [...form.detailOverrides];
    next[index] = override && Object.keys(override).length ? override : undefined;
    set({ detailOverrides: next });
  }

  function checkStep(index) {
    if (index === 0) {
      if (!form.registrationSiteId) return "กรุณาเลือกบริษัท";
      if (!form.typeId) return "กรุณาเลือกประเภท";
      if (!form.assetName.trim()) return "กรุณากรอกชื่อ";
      if (!quantityValid) return `จำนวนต้องเป็น 1–${MAX_QUANTITY} ชิ้น`;
      if (start == null || start < 1) return "กรุณากรอกเลขเริ่มต้น 3 หลัก เช่น 001";
      if (lastNumber > 999) return `เลขรหัสเกิน 999 (เริ่ม ${form.startNumber} จำนวน ${quantity} ชิ้น)`;
    }
    if (index === 1) {
      if (form.placement === "stock" && !form.stockLocationId) return "กรุณาเลือกคลัง";
      if (form.placement === "in_use" && !form.installLocationId) return "กรุณาเลือกสถานที่ใช้งาน";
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
    if (saving || photoProcessing) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/assets/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form, quantity, serials: layout.serial ? form.serials.slice(0, quantity) : [],
          splitDepartments: undefined, departmentIds: undefined, splitDetails: undefined, detailOverrides: undefined,
          ...(departmentIds ? { responsibleDepartmentIds: departmentIds } : {}),
          ...(pieceDetails ? { detailsList: pieceDetails } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      let photoError = "";
      if (photo && data.assets.length === 1) {
        const photoForm = new FormData();
        photoForm.append("photo", photo);
        const photoResponse = await fetch(`/api/assets/${data.assets[0].id}/photos`, { method: "POST", body: photoForm });
        const photoData = await photoResponse.json().catch(() => ({}));
        if (!photoResponse.ok || !photoData.success) photoError = photoData.error || "อัปโหลดรูปไม่สำเร็จ เพิ่มได้จากหน้าแก้ไข";
      }
      setResult({ ...data, photoError });
    } catch (error) {
      setMessage(error.message || "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  function receiveAnother() {
    setForm({ ...emptyForm, registrationSiteId: form.registrationSiteId });
    setPhoto(null);
    setResult(null);
    setStep(0);
    setMessage("");
  }

  if (result) {
    const ids = result.assets.map((asset) => asset.id).join(",");
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <p role="status" className="text-xl font-bold text-emerald-800">✓ รับเข้า {result.assets.length} ชิ้นแล้ว</p>
          <p className="mt-2 font-mono text-slate-700">{result.range}</p>
          <p className="mt-1 text-slate-600">{result.placement === "in_use" ? `ใช้งานอยู่ที่ ${result.placeLabel} (ส่วนกลาง)` : `เก็บที่ ${result.placeLabel}`}</p>
          {result.photoError && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{result.photoError}</p>}
          <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap">
            {canPrintLabels && <Link href={`/labels?assetIds=${ids}&from=receive`} className="rounded-lg bg-slate-900 px-5 py-3 text-center font-medium text-white hover:bg-blue-900">ไปติดสติ๊กเกอร์</Link>}
            {canIssue && result.placement === "stock" && (
              <Link href={`/issue?assetIds=${ids}`} className="rounded-lg bg-blue-700 px-5 py-3 text-center font-medium text-white hover:bg-blue-800">📤 ไปจ่ายของ</Link>
            )}
            <button type="button" onClick={receiveAnother} className="rounded-lg border border-slate-300 px-5 py-3 font-medium hover:bg-slate-50">รับของรายการต่อไป</button>
            <Link href={result.assets.length === 1 ? `/assets/${result.assets[0].id}` : "/assets"} className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">
              {result.assets.length === 1 ? "ดูรายละเอียด" : "ดูรายการ Asset"}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">รับของเข้า</h1>
        <p className="mt-2 text-slate-500">ของใหม่ทุกหมวด รับได้หลายชิ้นในครั้งเดียว รหัสเรียงต่อกันให้อัตโนมัติ</p>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-sm" aria-label="ขั้นตอน">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined}
              className={`rounded-lg border px-3 py-2 ${index === step ? "border-blue-500 bg-blue-50 font-semibold text-blue-900" : index < step ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-500"}`}>
              <span className="mr-1">{index < step ? "✓" : index + 1}</span>{label}
            </li>
          ))}
        </ol>

        {loadError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-700">{loadError}</p>}
        {!lookups && !loadError && <p className="mt-6 text-slate-500">กำลังโหลด…</p>}

        {lookups && step === 0 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="บริษัท" required hint="ใช้เป็นคำนำหน้ารหัส เช่น AMZAP26-NB-001">
                <select name="registrationSiteId" value={form.registrationSiteId} onChange={(e) => set({ registrationSiteId: e.target.value, startNumber: "" })} className={inputClass}>
                  <option value="">-- เลือกบริษัท --</option>
                  {assetCompanyOptions(lookups.sites).map((company) => <option key={company.id} value={company.id}>{company.label}</option>)}
                </select>
              </Field>
              <Field label="ประเภท" required>
                <select name="typeId" value={form.typeId} onChange={(e) => chooseType(e.target.value)} className={inputClass}>
                  <option value="">-- เลือกประเภท --</option>
                  {typeGroups.map((group) => (
                    <optgroup key={group.name} label={group.name}>
                      {group.items.map((row) => <option key={row.id} value={row.id}>{row.name} ({row.prefix})</option>)}
                    </optgroup>
                  ))}
                </select>
              </Field>
              <AssetSubtypeSelect assetTypeId={form.typeId} value={form.subtypeId} onChange={change} className={inputClass} />
              <Field label="ชื่อ" required>
                <input name="assetName" value={form.assetName} onChange={change} maxLength={200} placeholder="เช่น โต๊ะทำงาน, Notebook" className={inputClass} />
              </Field>
              <Field label="ยี่ห้อ"><input name="brand" value={form.brand} onChange={change} maxLength={100} className={inputClass} /></Field>
              <Field label="รุ่น"><input name="model" value={form.model} onChange={change} maxLength={150} className={inputClass} /></Field>
              <Field label="จำนวน" required hint={`สูงสุด ${MAX_QUANTITY} ชิ้นต่อครั้ง`}>
                <input name="quantity" type="number" min="1" max={MAX_QUANTITY} value={form.quantity} onChange={change} className={inputClass} />
              </Field>
              <Field label="เลขเริ่มต้น" required hint={
                !form.typeId || !form.registrationSiteId ? "เลือกบริษัทและประเภทก่อน"
                  : latest.key !== `${form.registrationSiteId}:${form.typeId}` ? "กำลังตรวจเลขล่าสุด…"
                    : latest.error || `ล่าสุดในระบบ: ${latest.number ?? "ยังไม่มี"} · รหัสที่จะได้ ${codeRange}`}>
                <input name="startNumber" inputMode="numeric" maxLength={3} value={form.startNumber}
                  onChange={(e) => set({ startNumber: e.target.value.replace(/\D/g, "") })} placeholder="001" className={`${inputClass} font-mono`} />
              </Field>
              <Field label="วันที่รับ" hint="เว้นว่าง = วันนี้">
                <input name="receivedDate" type="date" value={form.receivedDate} onChange={change} className={inputClass} />
              </Field>
            </div>

            {!layout.isIt && (
              <AssetDetailFields fields={layout.fields} details={form.details} inputClass={inputClass}
                hint={splitDetails ? "ค่าตั้งต้นของทุกชิ้น · ชิ้นที่ยังไม่แก้ช่องไหนจะตามค่านี้" : undefined}
                onChange={(details) => set({ details })} />
            )}

            {canSplitDetails && (
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={form.splitDetails} className="mt-1"
                  onChange={(event) => set({ splitDetails: event.target.checked, detailOverrides: [] })} />
                <span>
                  <span className="block font-medium">รายละเอียดต่างกันแต่ละชิ้น</span>
                  <span className="block text-sm text-slate-500">เช่น เก้าอี้รุ่นเดียวกันแต่คนละสี · แก้เฉพาะชิ้นที่ต่าง</span>
                </span>
              </label>
            )}

            {splitDetails && (
              <div className="space-y-3">
                {pieceDetails.map((details, index) => {
                  const override = form.detailOverrides[index];
                  const changed = Boolean(override && Object.keys(override).length);
                  return (
                    <AssetDetailFields key={index} fields={layout.fields} details={details} inputClass={inputClass}
                      title={<span className="font-mono text-lg">{pieceCode(index)}</span>}
                      hint={changed ? "แก้แล้ว ต่างจากค่าตั้งต้น" : null}
                      labelPrefix={`ชิ้นที่ ${index + 1}`}
                      className={`rounded-xl border p-4 ${changed ? "border-blue-300 bg-blue-50/40" : "border-slate-200 bg-white"}`}
                      actions={(
                        <span className="flex flex-wrap gap-3 text-sm">
                          {index > 0 && (
                            <button type="button" className="text-blue-700 underline hover:text-blue-900"
                              onClick={() => setPieceOverride(index, form.detailOverrides[index - 1] ? { ...form.detailOverrides[index - 1] } : undefined)}>
                              คัดลอกจากชิ้นก่อนหน้า
                            </button>
                          )}
                          {changed && (
                            <button type="button" className="text-slate-600 underline hover:text-slate-900" onClick={() => setPieceOverride(index, undefined)}>
                              ใช้ค่าตั้งต้น
                            </button>
                          )}
                        </span>
                      )}
                      onChange={(next) => setPieceOverride(index, detailDiff(next, form.details, layout.fields))} />
                  );
                })}
              </div>
            )}

            <Section title="ข้อมูลจัดซื้อและประกัน (ใช้กับทุกชิ้น)">
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="วันที่ซื้อ"><input name="purchaseDate" type="date" value={form.purchaseDate} onChange={change} className={inputClass} /></Field>
                <Field label="ราคาต่อชิ้น (บาท)"><input name="purchasePrice" type="number" min="0" step="0.01" value={form.purchasePrice} onChange={change} className={inputClass} /></Field>
                <Field label="ผู้ขาย">
                  <select name="vendorId" value={form.vendorId} onChange={change} className={inputClass}>
                    <option value="">ไม่ระบุ</option>
                    {lookups.vendors.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </select>
                </Field>
                <Field label="PO Number"><input name="poNumber" value={form.poNumber} onChange={change} maxLength={100} className={inputClass} /></Field>
                <Field label="Invoice Number"><input name="invoiceNumber" value={form.invoiceNumber} onChange={change} maxLength={100} className={inputClass} /></Field>
                <Field label="Cost Center"><input name="costCenter" value={form.costCenter} onChange={change} maxLength={100} className={inputClass} /></Field>
                <Field label="เริ่มประกัน"><input name="warrantyStart" type="date" value={form.warrantyStart} onChange={change} className={inputClass} /></Field>
                <Field label="หมดประกัน"><input name="warrantyEnd" type="date" min={form.warrantyStart || undefined} value={form.warrantyEnd} onChange={change} className={inputClass} /></Field>
                <Field label="ประเภทประกัน"><input name="warrantyType" value={form.warrantyType} onChange={change} maxLength={100} className={inputClass} /></Field>
              </div>
            </Section>

            {layout.serial && quantityValid && (
              <Section title={`Serial แยกแต่ละชิ้น (${quantity} ชิ้น)`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  {Array.from({ length: quantity }, (_, index) => (
                    <Field key={index} label={`ชิ้นที่ ${index + 1}${start != null ? ` · ${buildAssetCodePreview(site?.site_code, type?.prefix, String(start + index).padStart(3, "0"))}` : ""}`}>
                      <input value={form.serials[index] ?? ""} maxLength={150} className={`${inputClass} font-mono`}
                        onChange={(e) => {
                          const serials = [...form.serials];
                          serials[index] = e.target.value;
                          set({ serials });
                        }} />
                    </Field>
                  ))}
                </div>
              </Section>
            )}

            <Section title="รายละเอียดและหมายเหตุ">
              <div className="grid gap-5">
                <Field label="รายละเอียด"><textarea name="description" rows={3} value={form.description} onChange={change} className={inputClass} /></Field>
                <Field label="หมายเหตุ"><textarea name="notes" rows={3} value={form.notes} onChange={change} className={inputClass} /></Field>
              </div>
            </Section>

            {quantity === 1 && (
              <Section title="รูปถ่าย">
                <AssetPhotoField disabled={saving} photo={photo} onChange={setPhoto} onProcessingChange={setPhotoProcessing} />
              </Section>
            )}
          </section>
        )}

        {lookups && step === 1 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="sr-only">ไว้ที่ไหน</legend>
              {[
                ["stock", "เก็บในคลัง", "ยังไม่ได้ใช้งาน สถานะ In Stock ไว้จ่ายหรือติดตั้งภายหลัง"],
                ["in_use", "ใช้งานอยู่แล้ว", layout.isIt ? "อุปกรณ์ IT ต้องเก็บในคลังก่อน แล้วจึงมอบหมาย" : "ตั้งอยู่ที่สถานที่จริงแล้ว เป็นของส่วนกลาง"],
              ].map(([value, label, hint]) => {
                const disabled = value === "in_use" && layout.isIt;
                return (
                  <label key={value} className={`flex gap-3 rounded-xl border p-3 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${form.placement === value ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
                    <input type="radio" name="placement" value={value} checked={form.placement === value} disabled={disabled}
                      onChange={() => set({ placement: value })} className="mt-1" />
                    <span><span className="block font-medium">{label}</span><span className="block text-sm text-slate-500">{hint}</span></span>
                  </label>
                );
              })}
            </fieldset>

            {form.placement === "stock" ? (
              <Field label="คลัง" required hint="ตั้งตามหมวดไว้ให้แล้ว เปลี่ยนได้ · เพิ่มคลังได้ที่ ตั้งค่าระบบ › Master Data › สถานที่">
                <select name="stockLocationId" value={form.stockLocationId} onChange={change} className={inputClass}>
                  <option value="">-- เลือกคลัง --</option>
                  {stocks.map((row) => <option key={row.id} value={row.id}>{row.label || row.name}</option>)}
                </select>
              </Field>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="สถานที่ใช้งาน" required hint="ถ้ายังไม่มี เพิ่มได้ที่ ตั้งค่าระบบ › Master Data › สถานที่">
                  <select name="installLocationId" value={form.installLocationId} onChange={change} className={inputClass}>
                    <option value="">-- เลือกสถานที่ --</option>
                    {places.map((row) => <option key={row.id} value={row.id}>{row.label || row.name}</option>)}
                  </select>
                </Field>
                <Field label={splitDepartments ? "แผนกที่ดูแล (ค่าเริ่มต้นทุกชิ้น)" : "แผนกที่ดูแล"}>
                  <select name="responsibleDepartmentId" value={form.responsibleDepartmentId} onChange={change} className={inputClass}>
                    <option value="">ไม่ระบุ</option>
                    {lookups.departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </select>
                </Field>
                {quantityValid && quantity > 1 && (
                  <label className="flex items-start gap-2 md:col-span-2">
                    <input type="checkbox" checked={form.splitDepartments} className="mt-1"
                      onChange={(event) => set({ splitDepartments: event.target.checked, departmentIds: [] })} />
                    <span>
                      <span className="block font-medium">แยกแผนกที่ดูแลรายชิ้น</span>
                      <span className="block text-sm text-slate-500">ของอยู่ที่เดียวกัน แต่แต่ละชิ้นมีแผนกดูแลต่างกัน</span>
                    </span>
                  </label>
                )}
                {splitDepartments && (
                  <div className="md:col-span-2">
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {departmentIds.map((departmentId, index) => (
                        <div key={index} className="grid items-center gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                          <span className="font-mono text-sm text-slate-700">
                            {start != null ? buildAssetCodePreview(site?.site_code, type?.prefix, String(start + index).padStart(3, "0")) : `ชิ้นที่ ${index + 1}`}
                          </span>
                          <select aria-label={`แผนกที่ดูแลชิ้นที่ ${index + 1}`} value={departmentId} className={inputClass}
                            onChange={(event) => {
                              const next = [...form.departmentIds];
                              next[index] = event.target.value;
                              set({ departmentIds: next });
                            }}>
                            <option value="">ไม่ระบุ</option>
                            {lookups.departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {lookups && step === 2 && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["ของที่รับ", [type?.category_name, type?.name, form.assetName, [form.brand, form.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ")],
                ["จำนวน", `${quantity} ชิ้น`],
                ["รหัสที่จะได้", codeRange],
                ["ไว้ที่", form.placement === "stock"
                  ? `เก็บที่ ${place?.label || place?.name || "-"} (In Stock)`
                  : `ใช้งานที่ ${place?.label || place?.name || "-"} (ส่วนกลาง${!departmentSummary && department ? ` · ${department.name}` : ""})`],
                ...(departmentSummary ? [["แผนกที่ดูแล", departmentSummary.join(" · ")]] : []),
                ...(detailSummary ? [["รายละเอียดเฉพาะ", detailSummary.join(" / ")]] : []),
                ["Serial", layout.serial ? `${form.serials.slice(0, quantity).filter((serial) => serial?.trim()).length} จาก ${quantity} ชิ้น` : "ไม่ใช้"],
                ["วันที่รับ", form.receivedDate ? form.receivedDate.split("-").reverse().join("/") : "วันนี้"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-slate-500">{label}</dt>
                  <dd className={`mt-1 font-medium ${label === "รหัสที่จะได้" ? "font-mono" : ""}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              บันทึกทั้งชุดในครั้งเดียว ถ้ามีชิ้นใดไม่ผ่าน ระบบจะไม่บันทึกเลยสักชิ้น
            </p>
          </section>
        )}

        {lookups && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {message && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{message}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {step === 0
                ? <Link href="/assets" className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50">ยกเลิก</Link>
                : <button type="button" onClick={() => goTo(step - 1)} disabled={saving} className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50">← ย้อนกลับ</button>}
              {step < 2
                ? <button type="button" onClick={() => goTo(step + 1)} className="rounded-lg bg-slate-900 px-6 py-3 font-medium text-white hover:bg-blue-900">ถัดไป →</button>
                : <button type="button" onClick={save} disabled={saving || photoProcessing} className="rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                  {saving ? "กำลังบันทึก…" : `✓ บันทึก ${quantity} ชิ้น`}
                </button>}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
