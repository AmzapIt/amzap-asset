"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import EmployeePicker from "@/app/components/EmployeePicker";
import StockPicker from "@/app/components/StockPicker";
import { ADVANCE_ISSUE_DAYS, daysBetween, latestIssueDate } from "@/lib/issue-dates";
import { assetCodeAliases } from "@/lib/stock-search";
import { formatUserDisplayName } from "@/lib/user-display";

// จ่ายของ 3 ขั้น: ① จ่ายอะไร (Asset + Accessories) → ② ให้ใคร (เพิ่มพนักงานใหม่ได้) → ③ ตรวจแล้วบันทึก
// Asset บันทึกครั้งเดียวผ่าน POST /api/assets/issue (ทั้งชุดสำเร็จหรือไม่บันทึกเลย)
// Accessories บันทึกต่อทีละรายการ (มี request_id กันบันทึกซ้ำเมื่อกดบันทึกอีกครั้ง)

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const buttonClass = "rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50";
const STEPS = ["จ่ายอะไร", "ให้ใคร", "ตรวจแล้วบันทึก"];
const MAX_EMPLOYEE = 7;
const MAX_SHARED = 50;
const UNCERTAIN = "ไม่สามารถยืนยันผลการบันทึกได้ กรุณาตรวจข้อมูลในระบบก่อนทำรายการซ้ำ";
const emptyUser = { employee_code: "", full_name: "", nickname: "", full_name_en: "", nickname_en: "", position: "", email: "", department_id: "", location_id: "", is_active: "true" };

const brandModel = (brand, model) => (brand && model && model.toLocaleLowerCase().startsWith(brand.toLocaleLowerCase()) ? model : [brand, model].filter(Boolean).join(" "));
const serialNote = (serial) => (serial && serial !== "-" ? `S/N …${String(serial).slice(-4)}` : "");
const searchText = (...values) => values.filter(Boolean).join(" ").toLocaleLowerCase();
const showDate = (value) => (value ? value.split("-").reverse().join("/") : "–");
const accessoryName = (item) => [item.accessory_type, brandModel(item.brand, item.model)].filter(Boolean).join(" · ");

// POST แล้วแยก "ไม่สำเร็จแน่นอน" กับ "ไม่รู้ผล" (เน็ตหลุด / 5xx) เพื่อไม่ให้กดซ้ำจนบันทึกเกิน
async function post(url, body) {
  let response;
  try { response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error(UNCERTAIN), { uncertain: true }); }
  const data = await response.json().catch(() => null);
  if (!data || response.status >= 500) throw Object.assign(new Error(UNCERTAIN), { uncertain: true });
  if (!response.ok || !data.success) throw new Error(data.error || "บันทึกไม่สำเร็จ");
  return data;
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} className={buttonClass}>ปิด</button>
        </div>
        {children}
      </section>
    </div>
  );
}

export default function IssueWizard({ assets, users: initialUsers, locations, departments, today, accessories: accessoryStock = [], initialAssetIds = [], canCreateEmployee = false, canReceive = false, canIssueAccessories = false }) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [step, setStep] = useState(0);
  const [selectedIds, setSelectedIds] = useState(initialAssetIds);
  const [picks, setPicks] = useState([]); // Accessories: { id, quantity, requestId, done }
  const [stockId, setStockId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [target, setTarget] = useState("employee");
  const [userId, setUserId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [modal, setModal] = useState(false);
  const [userForm, setUserForm] = useState(emptyUser);
  const [saving, setSaving] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState("");
  const [assetResult, setAssetResult] = useState(null);
  const [result, setResult] = useState(null);

  const selected = selectedIds.map((id) => assets.find((asset) => asset.id === id)).filter(Boolean);
  const chosen = picks.map((pick) => ({ ...pick, item: accessoryStock.find((row) => row.id === pick.id) })).filter((row) => row.item);
  const employee = users.find((user) => user.id === userId);
  const place = locations.find((location) => location.id === locationId);
  const department = departments.find((row) => row.id === departmentId);
  const max = target === "shared" ? MAX_SHARED : MAX_EMPLOYEE;
  const latest = latestIssueDate(today);
  const stockItem = accessoryStock.find((row) => row.id === stockId);
  // เริ่มบันทึกไปแล้วบางส่วน = ห้ามแก้รายการ ให้กดบันทึกส่วนที่เหลือเท่านั้น
  const started = Boolean(assetResult) || picks.some((pick) => pick.done);

  const items = assets.filter((asset) => !selectedIds.includes(asset.id)).map((asset) => ({
    id: asset.id,
    group: [asset.category, asset.type].filter(Boolean).join(" · ") || "ไม่ระบุประเภท",
    title: asset.asset_code,
    detail: brandModel(asset.brand, asset.model) || asset.asset_name || "ไม่ระบุยี่ห้อ/รุ่น",
    note: [asset.stock_name, serialNote(asset.serial_number)].filter(Boolean).join(" · "),
    search: searchText(asset.asset_code, assetCodeAliases(asset.asset_code), asset.category, asset.type, asset.asset_name, asset.brand, asset.model, asset.serial_number, asset.stock_name),
  }));
  const accessoryItems = accessoryStock.filter((row) => !picks.some((pick) => pick.id === row.id)).map((row) => ({
    id: row.id,
    group: row.accessory_type,
    title: brandModel(row.brand, row.model) || row.accessory_type,
    detail: `คงเหลือ ${row.available_quantity}`,
    note: serialNote(row.serial_number),
    search: searchText(row.accessory_type, row.brand, row.model, row.serial_number),
  }));

  function addAccessory() {
    const count = Number(quantity);
    if (!stockItem) { setMessage("กรุณาเลือก Accessories"); return; }
    if (!Number.isInteger(count) || count < 1 || count > stockItem.available_quantity) { setMessage(`จำนวนต้องเป็น 1–${stockItem.available_quantity} ชิ้น`); return; }
    if (stockItem.serial_number && count !== 1) { setMessage("รายการที่มี Serial จ่ายได้ครั้งละ 1 ชิ้น"); return; }
    setPicks((previous) => [...previous, { id: stockItem.id, quantity: count, requestId: crypto.randomUUID(), done: false }]);
    setStockId("");
    setQuantity("1");
    setMessage("");
  }

  // เลือกพนักงานแล้ว: ใช้สถานที่ของพนักงานเป็นค่าเริ่มต้น (ถ้าไม่ใช่คลัง)
  function chooseEmployee(id) {
    setUserId(id);
    const user = users.find((row) => row.id === id);
    if (user?.location_id && locations.some((location) => location.id === user.location_id)) setLocationId(user.location_id);
  }

  async function addUser(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const data = await post("/api/users", userForm);
      const user = {
        ...data.user, id: String(data.user.id), is_active: true,
        department_id: userForm.department_id || null, location_id: userForm.location_id || null,
        department_name: departments.find((row) => row.id === userForm.department_id)?.name ?? null,
        location_name: locations.find((row) => row.id === userForm.location_id)?.name ?? null,
      };
      setUsers((previous) => [...previous, user]);
      setUserId(user.id);
      if (user.location_id) setLocationId(user.location_id);
      setUserForm(emptyUser);
      setModal(false);
    } catch (error) {
      setMessage(error.message);
      if (error.uncertain) setLocked(true);
    } finally {
      setSaving(false);
    }
  }

  function checkStep(index) {
    if (index === 0 && !selected.length && !chosen.length) return "กรุณาเลือก Asset หรือ Accessories อย่างน้อย 1 รายการ";
    if (index === 1) {
      if (target === "employee" && !userId) return "กรุณาเลือกพนักงาน";
      if (target === "shared" && chosen.length) return "Accessories จ่ายให้พนักงานเท่านั้น กลับไปขั้นที่ 1 เพื่อนำออก หรือเลือก \"ให้พนักงาน\"";
      if (target === "shared" && !selected.length) return "กรุณาเลือก Asset อย่างน้อย 1 ชิ้น";
      if (selected.length > max) {
        return target === "employee"
          ? `จ่ายให้พนักงานได้ครั้งละไม่เกิน ${MAX_EMPLOYEE} ชิ้น (ใบรับมอบ 1 ใบ) กรุณานำออกบางชิ้น`
          : `จ่ายส่วนกลางได้ครั้งละไม่เกิน ${MAX_SHARED} ชิ้น`;
      }
      if (selected.length && !locationId) return target === "employee" ? "กรุณาเลือกสถานที่ใช้งานของพนักงาน" : "กรุณาเลือกสถานที่ติดตั้ง";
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
    if (saving || locked) return;
    setSaving(true);
    setMessage("");
    let issued = assetResult;
    try {
      if (selected.length && !issued) {
        issued = await post("/api/assets/issue", {
          target, assetIds: selectedIds, date, locationId, assignmentNotes: notes,
          ...(target === "employee" ? { assignedTo: userId } : { departmentId: departmentId || null }),
        });
        setAssetResult(issued);
      }
      for (const pick of picks.filter((row) => !row.done)) {
        await post(`/api/users/${userId}/accessories`, { stock_item_id: pick.id, quantity: pick.quantity, issued_date: date, request_id: pick.requestId });
        setPicks((previous) => previous.map((row) => (row.requestId === pick.requestId ? { ...row, done: true } : row)));
      }
      setResult({
        target,
        assignments: issued?.assignments ?? [],
        placeLabel: issued?.placeLabel ?? place?.name ?? "",
        accessories: chosen.map((row) => `${accessoryName(row.item)} × ${row.quantity}`),
      });
    } catch (error) {
      setMessage(error.message || "บันทึกไม่สำเร็จ");
      if (error.uncertain) setLocked(true);
    } finally {
      setSaving(false);
    }
  }

  // จ่ายรายการต่อไป: ล้างฟอร์มแล้วโหลดรายการในคลังใหม่ (ของที่เพิ่งจ่ายจะหายไป)
  function issueAnother() {
    setResult(null);
    setAssetResult(null);
    setSelectedIds([]);
    setPicks([]);
    setNotes("");
    setStep(0);
    router.refresh();
  }

  if (result) {
    const ids = result.assignments.map((row) => row.asset_id).join(",");
    const count = result.assignments.length;
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <p role="status" className="text-xl font-bold text-emerald-800">
            ✓ จ่ายแล้ว{count ? ` Asset ${count} ชิ้น` : ""}{result.accessories.length ? ` · Accessories ${result.accessories.length} รายการ` : ""}
          </p>
          <p className="mt-2 text-slate-700">
            {result.target === "employee"
              ? `ให้ ${formatUserDisplayName(employee)}${count ? ` · ใช้งานที่ ${result.placeLabel}` : ""}`
              : `ส่วนกลาง · ${result.placeLabel}${department ? ` · ${department.name}` : ""}`}
          </p>
          {count > 0 && <p className="mt-1 font-mono text-sm text-slate-600">{result.assignments.map((row) => row.asset_code).join(", ")}</p>}
          {result.accessories.length > 0 && <p className="mt-1 text-sm text-slate-600">{result.accessories.join(", ")}</p>}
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
              : <Link href={count === 1 ? `/assets/${result.assignments[0].asset_id}` : "/assets"} className="rounded-lg border border-slate-300 px-5 py-3 text-center font-medium hover:bg-slate-50">ดูรายการ Asset</Link>}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">จ่ายของ</h1>
        <p className="mt-2 text-slate-500">จ่ายของจากคลังให้พนักงาน (รวมพนักงานใหม่) หรือติดตั้งเป็นของส่วนกลาง ไม่ต้องมีใบขอเบิก</p>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-sm" aria-label="ขั้นตอน">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined}
              className={`rounded-lg border px-3 py-2 ${index === step ? "border-blue-500 bg-blue-50 font-semibold text-blue-900" : index < step ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-500"}`}>
              <span className="mr-1">{index < step ? "✓" : index + 1}</span>{label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="mt-5 space-y-5">
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Asset</h2>
                {canReceive && <Link href="/receive" className="text-sm text-blue-700 hover:underline">ไม่มีในคลัง? รับของเข้าก่อน →</Link>}
              </div>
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
            </section>

            {canIssueAccessories && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <h2 className="font-semibold">Accessories <span className="text-sm font-normal text-slate-500">(ถ้ามี · จ่ายให้พนักงานเท่านั้น)</span></h2>
              <div className="grid gap-3 sm:grid-cols-[1fr_100px_auto] sm:items-end">
                <StockPicker placeholder="พิมพ์ประเภท ยี่ห้อ หรือรุ่น เช่น เมาส์" emptyText="ไม่มี Accessories ในคลัง" items={accessoryItems} value={stockId} onChange={setStockId} />
                <input aria-label="จำนวน Accessories" type="number" min="1" max={stockItem?.available_quantity || 1} value={quantity} onChange={(event) => setQuantity(event.target.value)} className={inputClass} />
                <button type="button" onClick={addAccessory} className={buttonClass}>เพิ่ม</button>
              </div>
              {chosen.length > 0 && (
                <ul className="space-y-2">
                  {chosen.map((row) => (
                    <li key={row.requestId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                      <span>{accessoryName(row.item)} · {row.quantity} ชิ้น</span>
                      <button type="button" onClick={() => setPicks((previous) => previous.filter((pick) => pick.requestId !== row.requestId))} className="text-red-700 hover:underline">นำออก</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>}
            <p className="text-sm font-medium">เลือกแล้ว Asset {selected.length} ชิ้น · Accessories {chosen.length} รายการ</p>
          </div>
        )}

        {step === 1 && (
          <section className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="sr-only">ให้ใคร</legend>
              {[
                ["employee", "ให้พนักงาน", `พนักงานถือครอง พิมพ์ใบรับมอบให้เซ็น (Asset ไม่เกิน ${MAX_EMPLOYEE} ชิ้นต่อใบ)`],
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
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1">
                      <EmployeePicker label="พนักงาน *" users={users} value={userId} onChange={chooseEmployee} required />
                    </div>
                    {canCreateEmployee && <button type="button" onClick={() => { setMessage(""); setModal(true); }} disabled={locked} className={buttonClass}>+ เพิ่มพนักงานใหม่</button>}
                  </div>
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
              {selected.length > 0 && (
                <label className="block text-sm font-medium">{target === "employee" ? "สถานที่ใช้งาน *" : "สถานที่ติดตั้ง *"}
                  <select value={locationId} onChange={(event) => setLocationId(event.target.value)} className={inputClass}>
                    <option value="">-- เลือกสถานที่ --</option>
                    {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </select>
                  {target === "employee" && <span className="mt-1 block text-xs font-normal text-slate-500">ตั้งตามสถานที่ของพนักงานให้แล้ว เปลี่ยนได้</span>}
                </label>
              )}
              <label className="block text-sm font-medium">วันที่จ่าย *
                <input type="date" value={date} max={latest} onChange={(event) => setDate(event.target.value)} className={inputClass} />
                <span className="mt-1 block text-xs font-normal text-slate-500">วันที่ได้รับของจริง · ล่วงหน้าได้ไม่เกิน {ADVANCE_ISSUE_DAYS} วัน</span>
              </label>
              {selected.length > 0 && (
                <label className="block text-sm font-medium md:col-span-2">หมายเหตุ
                  <textarea rows={2} value={notes} maxLength={2000} onChange={(event) => setNotes(event.target.value)} className={inputClass} />
                </label>
              )}
            </div>
            {selected.length > max && (
              <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                เลือกไว้ {selected.length} ชิ้น เกินที่จ่าย{target === "employee" ? "ให้พนักงาน" : "ส่วนกลาง"}ได้ต่อครั้ง ({max} ชิ้น) กลับไปขั้นที่ 1 เพื่อนำออก
              </p>
            )}
            {target === "shared" && chosen.length > 0 && (
              <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Accessories จ่ายให้พนักงานเท่านั้น กลับไปขั้นที่ 1 เพื่อนำออก</p>
            )}
          </section>
        )}

        {step === 2 && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["ให้", target === "employee" ? formatUserDisplayName(employee) : `ส่วนกลาง${department ? ` · ${department.name}` : ""}`],
                ...(selected.length ? [["สถานที่", place?.name ?? "-"]] : []),
                ["วันที่จ่าย", `${showDate(date)}${date > today ? ` (ล่วงหน้า ${daysBetween(today, date)} วัน)` : date < today ? ` (ย้อนหลัง ${daysBetween(date, today)} วัน)` : ""}`],
                ["จำนวน", [selected.length ? `Asset ${selected.length} ชิ้น` : "", chosen.length ? `Accessories ${chosen.length} รายการ` : ""].filter(Boolean).join(" · ")],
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
                  <span className="text-slate-500">{assetResult ? "✓ บันทึกแล้ว" : `จาก ${asset.stock_name}`}</span>
                </li>
              ))}
              {chosen.map((row) => (
                <li key={row.requestId} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span>{accessoryName(row.item)} · {row.quantity} ชิ้น</span>
                  <span className="text-slate-500">{row.done ? "✓ บันทึกแล้ว" : "Accessories"}</span>
                </li>
              ))}
            </ul>
            {started && !locked && (
              <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">บันทึกไปแล้วบางส่วน รายการที่มี ✓ จะไม่ถูกบันทึกซ้ำ กด &quot;บันทึกส่วนที่เหลือ&quot; เพื่อทำต่อ</p>
            )}
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Asset บันทึกทั้งชุดในครั้งเดียว ถ้ามีชิ้นใดไม่ผ่าน ระบบจะไม่บันทึก Asset เลยสักชิ้น
              {target === "employee" ? " · บันทึกแล้วพิมพ์ใบรับมอบให้พนักงานเซ็นได้ทันที" : ""}
            </p>
          </section>
        )}

        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {message && !modal && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{message}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {step === 0
              ? <Link href="/" className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50">ยกเลิก</Link>
              : <button type="button" onClick={() => goTo(step - 1)} disabled={saving || started} className="rounded-lg border border-slate-200 px-5 py-3 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">← ย้อนกลับ</button>}
            {step < 2
              ? <button type="button" onClick={() => goTo(step + 1)} className="rounded-lg bg-slate-900 px-6 py-3 font-medium text-white hover:bg-blue-900">ถัดไป →</button>
              : <button type="button" onClick={save} disabled={saving || locked} className="rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                {saving ? "กำลังบันทึก…" : started ? "บันทึกส่วนที่เหลือ" : "✓ บันทึกจ่าย"}
              </button>}
          </div>
        </div>
      </div>

      {modal && (
        <Modal title="เพิ่มพนักงานใหม่" onClose={() => !saving && setModal(false)}>
          <form onSubmit={addUser} className="space-y-4">
            <p className="text-sm text-slate-500">บันทึกพนักงานทันที แล้วเลือกให้อัตโนมัติ</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {[["employee_code", "รหัสพนักงาน"], ["full_name", "ชื่อ–นามสกุล *"], ["nickname", "ชื่อเล่น"], ["full_name_en", "ชื่อภาษาอังกฤษ"], ["nickname_en", "ชื่อเล่นภาษาอังกฤษ"], ["position", "ตำแหน่ง"], ["email", "Email"]].map(([name, label]) => (
                <label key={name} className="text-sm font-medium">{label}
                  <input className={inputClass} name={name} type={name === "email" ? "email" : "text"} value={userForm[name]} required={name === "full_name"}
                    onChange={(event) => setUserForm((previous) => ({ ...previous, [name]: event.target.value }))} />
                </label>
              ))}
              <label className="text-sm font-medium">แผนก
                <select className={inputClass} value={userForm.department_id} onChange={(event) => setUserForm((previous) => ({ ...previous, department_id: event.target.value }))}>
                  <option value="">ไม่ระบุ</option>
                  {departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">สถานที่
                <select className={inputClass} value={userForm.location_id} onChange={(event) => setUserForm((previous) => ({ ...previous, location_id: event.target.value }))}>
                  <option value="">ไม่ระบุ</option>
                  {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </select>
              </label>
            </div>
            {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
            <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={saving || locked}>
              {saving ? "กำลังบันทึก…" : "บันทึกพนักงาน"}
            </button>
          </form>
        </Modal>
      )}
    </main>
  );
}
