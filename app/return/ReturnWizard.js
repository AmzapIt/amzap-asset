"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import EmployeePicker from "@/app/components/EmployeePicker";
import StockPicker from "@/app/components/StockPicker";
import { latestReturnDate } from "@/lib/issue-dates";
import { assetCodeAliases } from "@/lib/stock-search";
import { formatUserDisplayName } from "@/lib/user-display";

// รับคืน 3 ขั้น: ① คืนอะไร → ② สภาพและเข้าคลังไหน → ③ ตรวจแล้วบันทึก
// บันทึกครั้งเดียวผ่าน POST /api/assets/return (ทั้งชุดสำเร็จหรือไม่บันทึกเลย)

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const STEPS = ["คืนอะไร", "สภาพและคลัง", "ตรวจแล้วบันทึก"];
const MAX_RETURN = 50;

const brandModel = (brand, model) => (brand && model && model.toLocaleLowerCase().startsWith(brand.toLocaleLowerCase()) ? model : [brand, model].filter(Boolean).join(" "));
const searchText = (...values) => values.filter(Boolean).join(" ").toLocaleLowerCase();
const showDate = (value) => (value ? value.split("-").reverse().join("/") : "–");
const holderText = (asset) => (asset.assignment_type === "shared"
  ? `ส่วนกลาง · ${asset.location_name ?? "-"}`
  : asset.holder_id ? `${asset.holder_name}${asset.holder_nickname ? ` (${asset.holder_nickname})` : ""}` : "ข้อมูลเก่า ไม่มีผู้ถือในระบบ");

export default function ReturnWizard({ assets, users, stocks, today, initialUserId = "", initialAssetIds = [] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [userId, setUserId] = useState(initialUserId);
  const [picked, setPicked] = useState(() => initialAssetIds.map((id) => newPick(assets.find((asset) => asset.id === id))));
  const [returnerId, setReturnerId] = useState("");
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  function newPick(asset) {
    return { id: asset.id, condition: "ready", stockId: asset.default_stock_id ?? stocks[0]?.id ?? "" };
  }

  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const pickedIds = new Set(picked.map((pick) => pick.id));
  const selected = picked.map((pick) => ({ ...pick, asset: byId.get(pick.id) })).filter((row) => row.asset);
  const employee = users.find((user) => user.id === userId);
  const employeeAssets = userId ? assets.filter((asset) => asset.holder_id === userId) : [];
  const legacy = selected.filter((row) => !row.asset.assignment_id);
  const returner = legacy.length ? (userId || returnerId) : "";
  const stockName = (id) => stocks.find((stock) => stock.id === id)?.name ?? "-";
  // คืนห้ามวันอนาคต ยกเว้นของที่รับมอบล่วงหน้า (เลือกวันได้ถึงวันรับมอบนั้น)
  const maxDate = selected.reduce((latest, row) => {
    const limit = latestReturnDate(today, row.asset.assigned_date);
    return limit > latest ? limit : latest;
  }, today);

  const items = assets.filter((asset) => !pickedIds.has(asset.id)).map((asset) => ({
    id: asset.id,
    group: [asset.category, asset.type].filter(Boolean).join(" · ") || "ไม่ระบุประเภท",
    title: asset.asset_code,
    detail: brandModel(asset.brand, asset.model) || asset.asset_name || "ไม่ระบุยี่ห้อ/รุ่น",
    note: holderText(asset),
    search: searchText(asset.asset_code, assetCodeAliases(asset.asset_code), asset.category, asset.type, asset.asset_name, asset.brand, asset.model, asset.serial_number, asset.holder_name, asset.holder_nickname, asset.location_name),
  }));

  const add = (asset) => setPicked((previous) => (previous.some((pick) => pick.id === asset.id) ? previous : [...previous, newPick(asset)]));
  const remove = (id) => setPicked((previous) => previous.filter((pick) => pick.id !== id));
  const toggle = (asset) => (pickedIds.has(asset.id) ? remove(asset.id) : add(asset));
  const update = (id, patch) => setPicked((previous) => previous.map((pick) => (pick.id === id ? { ...pick, ...patch } : pick)));

  function checkStep(index) {
    if (index === 0) {
      if (!selected.length) return "กรุณาเลือกของที่รับคืนอย่างน้อย 1 ชิ้น";
      if (selected.length > MAX_RETURN) return `รับคืนได้ครั้งละไม่เกิน ${MAX_RETURN} ชิ้น`;
    }
    if (index === 1) {
      if (!date) return "กรุณาเลือกวันที่รับคืน";
      if (date > maxDate) return "วันที่รับคืนต้องไม่เป็นวันในอนาคต";
      if (!reason.trim()) return "กรุณาระบุเหตุผลการรับคืน";
      if (selected.some((row) => !row.stockId)) return "กรุณาเลือกคลังให้ครบทุกชิ้น";
      if (legacy.length && !returner) return "มีของข้อมูลเก่าที่ไม่มีผู้ถือในระบบ กรุณาระบุพนักงานผู้คืนจริง";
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
      const response = await fetch("/api/assets/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date, reason, returnedByUserId: returner || null,
          items: selected.map((row) => ({ assetId: row.id, assignmentId: row.asset.assignment_id, condition: row.condition, stockLocationId: row.stockId })),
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

  function returnAnother() {
    setResult(null);
    setPicked([]);
    setUserId("");
    setReturnerId("");
    setReason("");
    setStep(0);
    router.refresh();
  }

  if (result) {
    const repair = result.items.filter((item) => item.condition === "repair").length;
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <p role="status" className="text-xl font-bold text-emerald-800">✓ รับคืนแล้ว {result.items.length} ชิ้น</p>
          <ul className="mt-3 space-y-1 text-sm text-slate-700">
            {result.items.map((item) => (
              <li key={item.asset_id}><span className="font-mono">{item.asset_code}</span> → {item.stock_name} · {item.condition === "repair" ? "ส่งซ่อม (Repair)" : "พร้อมใช้ (In Stock)"}</li>
            ))}
          </ul>
          {repair > 0 && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">มี {repair} ชิ้นสถานะ Repair · ซ่อมเสร็จแล้วกด &quot;ซ่อมเสร็จ พร้อมใช้งาน&quot; ที่หน้ารายละเอียดของชิ้นนั้น</p>}
          <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap">
            <button type="button" onClick={returnAnother} className="rounded-lg bg-slate-900 px-5 py-3 font-medium text-white hover:bg-blue-900">รับคืนรายการต่อไป</button>
            {userId && <Link href={`/users/${userId}`} className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">ดูของที่พนักงานยังถือ</Link>}
            <Link href="/stock" className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">ดูคลัง</Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">รับคืน</h1>
        <p className="mt-2 text-slate-500">รับของคืนจากพนักงาน หรือถอดของส่วนกลาง กลับเข้าคลัง</p>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-sm" aria-label="ขั้นตอน">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined}
              className={`rounded-lg border px-3 py-2 ${index === step ? "border-blue-500 bg-blue-50 font-semibold text-blue-900" : index < step ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-500"}`}>
              <span className="mr-1">{index < step ? "✓" : index + 1}</span>{label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div>
              <EmployeePicker label="คืนจากพนักงาน" users={users} value={userId} onChange={setUserId} emptyLabel="ไม่ระบุ (ค้นด้วยรหัสด้านล่าง)" />
              {userId && (
                employeeAssets.length ? (
                  <div className="mt-3 rounded-lg border border-slate-200">
                    <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-sm">
                      <span className="font-medium">{formatUserDisplayName(employee)} ถืออยู่ {employeeAssets.length} ชิ้น</span>
                      <button type="button" onClick={() => employeeAssets.forEach(add)} className="text-blue-700 hover:underline">เลือกทั้งหมด</button>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {employeeAssets.map((asset) => (
                        <li key={asset.id}>
                          <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                            <input type="checkbox" checked={pickedIds.has(asset.id)} onChange={() => toggle(asset)} />
                            <span><strong className="font-mono">{asset.asset_code}</strong> · {brandModel(asset.brand, asset.model) || asset.asset_name}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : <p className="mt-2 text-sm text-slate-500">พนักงานคนนี้ไม่ได้ถือ Asset ในระบบ</p>
              )}
            </div>

            <StockPicker label="หรือค้นด้วยรหัส / ชื่อผู้ถือ / สถานที่ (ของส่วนกลางค้นที่นี่)" placeholder="พิมพ์รหัส เช่น nb18, ชื่อพนักงาน หรือห้อง"
              emptyText="ไม่มีของที่ใช้งานอยู่" clearOnSelect items={items}
              onChange={(id) => { const asset = byId.get(id); if (asset) add(asset); }} />

            {selected.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">เลือกแล้ว {selected.length} ชิ้น</p>
                <ul className="space-y-2">
                  {selected.map(({ asset }) => (
                    <li key={asset.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                      <span><strong className="font-mono">{asset.asset_code}</strong> · {brandModel(asset.brand, asset.model) || asset.asset_name} <span className="text-slate-500">· {holderText(asset)}</span></span>
                      <button type="button" onClick={() => remove(asset.id)} className="text-red-700 hover:underline">นำออก</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {step === 1 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="grid gap-5 md:grid-cols-2">
              <label className="block text-sm font-medium">วันที่รับคืน *
                <input type="date" value={date} max={maxDate} onChange={(event) => setDate(event.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">เหตุผลการรับคืน *
                <input value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} placeholder="เช่น เปลี่ยนเครื่อง, ลาออก, ย้ายแผนก" className={inputClass} />
              </label>
              {legacy.length > 0 && !userId && (
                <div className="md:col-span-2">
                  <EmployeePicker label="พนักงานผู้คืนจริง *" users={users} value={returnerId} onChange={setReturnerId} required />
                  <p className="mt-1 text-xs text-slate-500">{legacy.map((row) => row.asset.asset_code).join(", ")} เป็นข้อมูลเก่าที่ไม่มีผู้ถือในระบบ ต้องระบุผู้คืน</p>
                </div>
              )}
            </div>

            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {selected.map(({ asset, condition, stockId }) => (
                <li key={asset.id} className="grid gap-3 p-3 text-sm md:grid-cols-[1fr_auto_200px] md:items-center">
                  <span><strong className="font-mono">{asset.asset_code}</strong> · {brandModel(asset.brand, asset.model) || asset.asset_name}</span>
                  <span className="flex gap-1" role="radiogroup" aria-label={`สภาพ ${asset.asset_code}`}>
                    {[["ready", "พร้อมใช้"], ["repair", "ส่งซ่อม"]].map(([value, label]) => (
                      <button key={value} type="button" role="radio" aria-checked={condition === value} onClick={() => update(asset.id, { condition: value })}
                        className={`rounded-lg border px-3 py-1.5 ${condition === value ? (value === "repair" ? "border-amber-500 bg-amber-50 font-semibold text-amber-900" : "border-emerald-500 bg-emerald-50 font-semibold text-emerald-900") : "border-slate-200 text-slate-600"}`}>
                        {label}
                      </button>
                    ))}
                  </span>
                  <select aria-label={`คลังของ ${asset.asset_code}`} value={stockId} onChange={(event) => update(asset.id, { stockId: event.target.value })} className="rounded-lg border border-slate-300 bg-white p-2">
                    {stocks.map((stock) => <option key={stock.id} value={stock.id}>{stock.name}</option>)}
                  </select>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">คลังตั้งตามหมวดของแต่ละชิ้นไว้ให้แล้ว เปลี่ยนได้ · พร้อมใช้ = In Stock จ่ายต่อได้ทันที · ส่งซ่อม = Repair</p>
          </section>
        )}

        {step === 2 && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <dl className="grid gap-4 sm:grid-cols-3">
              {[
                ["วันที่รับคืน", showDate(date)],
                ["เหตุผล", reason.trim()],
                ["จำนวน", `${selected.length} ชิ้น`],
                ...(returner ? [["ผู้คืน (ข้อมูลเก่า)", formatUserDisplayName(users.find((user) => user.id === returner))]] : []),
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-slate-500">{label}</dt>
                  <dd className="mt-1 font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {selected.map(({ asset, condition, stockId }) => (
                <li key={asset.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span><strong className="font-mono">{asset.asset_code}</strong> · <span className="text-slate-500">จาก {holderText(asset)}</span></span>
                  <span>→ {stockName(stockId)} · {condition === "repair" ? <span className="text-amber-800">ส่งซ่อม</span> : <span className="text-emerald-800">พร้อมใช้</span>}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">บันทึกทั้งชุดในครั้งเดียว ถ้ามีชิ้นใดไม่ผ่าน ระบบจะไม่บันทึกเลยสักชิ้น</p>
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
                {saving ? "กำลังบันทึก…" : `✓ บันทึกรับคืน ${selected.length} ชิ้น`}
              </button>}
          </div>
        </div>
      </div>
    </main>
  );
}
