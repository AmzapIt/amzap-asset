"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { readApiResponse } from "@/lib/client-api";
import EmployeePicker from "@/app/components/EmployeePicker";
import { latestReturnDate } from "@/lib/issue-dates";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function AssignmentForm({
  assetId,
  assetStatus,
  assetLocationId,
  // คลังทั้งหมด [{id,label}] และคลังเริ่มต้นของหมวด (migration 045)
  stockLocations = [],
  defaultStockLocationId = null,
  currentId,
  currentAssignedDate,
  users,
  locations,
  departments = [],
  today,
  canIssue,
  canReturn,
  currentShared = false,
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [condition, setCondition] = useState("ready");
  const [issueEmployeeId, setIssueEmployeeId] = useState("");
  const [issueLocationId, setIssueLocationId] = useState("");
  // employee = เบิกให้พนักงาน · shared = ติดตั้งเป็น Asset ส่วนกลาง (ไม่มีผู้ถือ)
  const [target, setTarget] = useState("employee");
  const shared = target === "shared";
  const legacyReturn = !currentId && assetStatus === "In Use";
  const returning = Boolean(currentId) || legacyReturn;
  const stockIds = new Set(stockLocations.map((stock) => String(stock.id)));
  const inStockRoom = assetLocationId != null && stockIds.has(String(assetLocationId));
  const currentStockName = stockLocations.find((stock) => String(stock.id) === String(assetLocationId))?.label ?? "คลัง";
  const canAssign = !returning && assetStatus === "In Stock" && inStockRoom;
  const canMarkReady = !returning && assetStatus === "Repair" && inStockRoom;
  const action = returning ? "return" : canMarkReady ? "ready" : "assign";
  // จ่าย = สิทธิ์ asset.issue · รับคืน/พร้อมใช้ = สิทธิ์ asset.return
  const canWrite = action === "assign" ? canIssue : canReturn;
  // ปลายทางของการมอบหมายต้องไม่ใช่คลัง
  const destinationLocations = locations.filter((location) => !stockIds.has(String(location.id)));
  const [returnStockId, setReturnStockId] = useState(defaultStockLocationId ?? "");
  const returnStockName = stockLocations.find((stock) => String(stock.id) === String(returnStockId))?.label ?? "คลัง";
  // ห้องแสดงใต้สาขาของตัวเอง: "Amzap โรงงาน 2" แล้วตามด้วย "Amzap โรงงาน 2 › ห้องประชุม"
  const locationOptions = [...destinationLocations].sort((a, b) =>
    String(a.label ?? a.name).localeCompare(String(b.label ?? b.name), "th"));
  const activeDepartments = departments.filter((department) => department.is_active);
  const activeUsers = users.filter((user) => user.is_active);

  if (!canWrite) {
    return <p className="my-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
      บัญชีนี้ไม่มีสิทธิ์{action === "assign" ? "จ่าย" : "รับคืน"} Asset
    </p>;
  }

  if (!returning && !canAssign && !canMarkReady) {
    return <p className="my-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
      มอบหมายให้พนักงานได้เมื่อ Asset อยู่ในคลังและมีสถานะ In Stock เท่านั้น
      {assetStatus === "Repair" ? " หลังซ่อมเสร็จให้เปลี่ยนสถานะเป็น In Stock ก่อน" : ""}
    </p>;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const employeeField = legacyReturn ? "returnedByUserId" : action === "assign" && !shared ? "assignedTo" : null;
    if (employeeField && !fields[employeeField]) {
      setMessage("กรุณาเลือกพนักงานก่อนบันทึก");
      return;
    }
    if (action === "assign" && !fields.locationId) {
      setMessage(shared ? "กรุณาเลือกสถานที่ติดตั้ง" : "กรุณาเลือก Location ปลายทาง");
      return;
    }
    if (!window.confirm(returning
      ? `ยืนยัน${currentShared ? "ถอด Asset ส่วนกลาง" : "รับคืน"}เข้า${returnStockName} เป็น${condition === "ready" ? " In Stock" : " Repair"}?${currentShared ? "" : " Asset Owner จะถูกล้างอัตโนมัติ"}`
      : canMarkReady
        ? "ยืนยันว่าเครื่องซ่อมเสร็จและพร้อมเบิก?"
        : shared
          ? "ยืนยันติดตั้งเป็น Asset ส่วนกลาง? เครื่องจะไม่มีผู้ถือ"
          : "ยืนยันเบิก Asset ให้พนักงาน? Asset Owner จะเปลี่ยนเป็นผู้รับอัตโนมัติ")) return;

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/assets/${assetId}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fields,
          action,
          ...(action === "assign" ? { target } : {}),
          expectedAssignmentId: currentId,
        }),
      });
      await readApiResponse(response);
      setMessage("บันทึกเรียบร้อย");
      router.refresh();
    } catch (error) {
      setMessage(error.message || "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="my-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
      <h3 className="font-semibold text-slate-800">
        {returning ? (currentShared ? "ถอด Asset ส่วนกลางเข้าคลัง" : "รับคืนเข้าคลัง") : canMarkReady ? "ซ่อมเสร็จ · พร้อมเบิก" : `มอบ Asset จาก${currentStockName}`}
      </h3>
      {!returning && !canMarkReady && (
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <legend className="mb-1 font-medium">มอบให้</legend>
          {[["employee", "พนักงาน"], ["shared", "ใช้งานส่วนกลาง"]].map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="targetChoice" checked={target === value}
                onChange={() => { setTarget(value); setIssueLocationId(""); setMessage(""); }} />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      <p className="text-sm text-slate-600">
        {returning
          ? currentShared
            ? "ถอดออกจากจุดติดตั้ง ระบบปิดการใช้งานส่วนกลางและย้ายเข้าคลังที่เลือก โดยเก็บเหตุผลและสภาพเครื่อง"
            : "รับคืนครั้งเดียว ระบบปิด Assignment ย้ายเข้าคลังที่เลือก และล้าง Asset Owner โดยเก็บผู้ส่งคืน เหตุผล และสภาพเครื่อง"
          : canMarkReady
            ? `บันทึกผลการซ่อมครั้งเดียว แล้วเปลี่ยนสถานะเป็น In Stock ใน${currentStockName}`
            : shared
              ? "สำหรับของใช้ร่วมกัน เช่น ทีวีห้องประชุม ปริ้นเตอร์ส่วนกลาง หรือกล้อง เครื่องจะไม่มีผู้ถือ และไม่ขึ้นในใบคืนหรือใบตรวจยืนยันของใคร"
              : "เลือกพนักงานและ Location ครั้งเดียว ระบบบันทึก Assignment และตั้ง Asset Owner เป็นผู้รับใหม่ รหัส Asset ไม่เปลี่ยน"}
      </p>
      {legacyReturn && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Asset นี้ไม่มีประวัติการมอบหมายเดิม กรุณาเลือกคนที่ส่งคืนจริง ไม่อ้างอิง Asset Owner โดยอัตโนมัติ
        </p>
      )}
      <label className="block text-sm font-medium">
        วันที่
        <input
          required
          type="date"
          name="date"
          min={currentId ? currentAssignedDate : undefined}
          max={latestReturnDate(today, currentAssignedDate)}
          defaultValue={latestReturnDate(today, currentAssignedDate)}
          className={inputClass}
        />
      </label>

      {canMarkReady ? (
        <label className="block text-sm font-medium">
          ผลการซ่อม / ตรวจเช็ก <span className="text-red-600">*</span>
          <textarea
            required
            name="readyReason"
            maxLength={1000}
            rows={3}
            placeholder="เช่น เปลี่ยนแบตเตอรี่และทดสอบใช้งานแล้ว"
            className={inputClass}
          />
        </label>
      ) : returning ? (
        <div className="grid gap-4 md:grid-cols-2">
          {legacyReturn && (
            <div className="md:col-span-2">
              <EmployeePicker name="returnedByUserId" label="พนักงานที่ส่งคืนจริง" users={users} required />
            </div>
          )}
          <label className="block text-sm font-medium">
            คืนเข้าคลัง <span className="text-red-600">*</span>
            <select required name="returnLocationId" value={returnStockId} onChange={(event) => setReturnStockId(event.target.value)} className={inputClass}>
              {stockLocations.map((stock) => <option key={stock.id} value={stock.id}>{stock.label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">
            สภาพเครื่อง <span className="text-red-600">*</span>
            <select
              required
              name="returnCondition"
              value={condition}
              onChange={(event) => setCondition(event.target.value)}
              className={inputClass}
            >
              <option value="ready">พร้อมใช้ → In Stock</option>
              <option value="repair">ต้องซ่อม → Repair</option>
            </select>
          </label>
          <label className="block text-sm font-medium md:col-span-2">
            เหตุผลการรับคืน <span className="text-red-600">*</span>
            <textarea
              required
              name="returnReason"
              maxLength={1000}
              rows={3}
              placeholder={currentShared ? "เช่น ย้ายออกจากห้อง เสีย หรือเปลี่ยนเครื่องใหม่" : "เช่น พนักงานลาออก เปลี่ยนเครื่อง หรือย้ายตำแหน่ง"}
              className={inputClass}
            />
          </label>
        </div>
      ) : shared ? (
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm font-medium">
            สถานที่ติดตั้ง <span className="text-red-600">*</span>
            <select required name="locationId" className={inputClass} value={issueLocationId} onChange={(event) => setIssueLocationId(event.target.value)}>
              <option value="">เลือกสถานที่</option>
              {locationOptions.map((location) => (
                <option key={location.id} value={location.id}>
                  {[location.label ?? location.name, location.building, location.floor].filter(Boolean).join(" / ")}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-slate-500">ห้องเพิ่มได้ที่ ตั้งค่าระบบ → Master Data → สถานที่ (เลือกช่อง “อยู่ในสาขา”)</span>
          </label>
          <label className="block text-sm font-medium">
            แผนกที่ดูแล
            <select name="departmentId" className={inputClass} defaultValue="">
              <option value="">ไม่ระบุ</option>
              {activeDepartments.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium md:col-span-2">
            หมายเหตุ
            <textarea name="assignmentNotes" maxLength={10000} rows={3} placeholder="เช่น ติดผนังด้านหน้าห้อง" className={inputClass} />
          </label>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <EmployeePicker
            name="assignedTo"
            label="พนักงาน"
            users={activeUsers}
            value={issueEmployeeId}
            required
            onChange={(selectedId) => {
              const user = activeUsers.find((item) => String(item.id) === selectedId);
              setIssueEmployeeId(selectedId);
              const userLocationId = user?.location_id == null ? "" : String(user.location_id);
              setIssueLocationId(destinationLocations.some((location) => String(location.id) === userLocationId)
                ? userLocationId
                : "");
            }}
          />
          <label className="block text-sm font-medium">
            Location ปลายทาง <span className="text-red-600">*</span>
            <select required name="locationId" className={inputClass} value={issueLocationId} onChange={(event) => setIssueLocationId(event.target.value)}>
              <option value="">เลือกสถานที่</option>
              {locationOptions.map((location) => (
                <option key={location.id} value={location.id}>
                  {[location.label ?? location.name, location.building, location.floor].filter(Boolean).join(" / ")}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-slate-500">เลือกพนักงานแล้วระบบเติม Location ให้อัตโนมัติ หากไม่ตรงสามารถเปลี่ยนได้</span>
          </label>
          <label className="block text-sm font-medium md:col-span-2">
            หมายเหตุการมอบหมาย
            <textarea name="assignmentNotes" maxLength={10000} rows={3} className={inputClass} />
          </label>
        </div>
      )}
      <button
        disabled={busy || (returning ? legacyReturn && users.length === 0 : canMarkReady ? false : (!shared && activeUsers.length === 0) || destinationLocations.length === 0)}
        className="rounded-lg bg-slate-900 px-4 py-2.5 font-medium text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "กำลังบันทึก…" : returning ? (currentShared ? `ถอดเข้า${returnStockName}` : `รับคืนเข้า${returnStockName}`) : canMarkReady ? "บันทึกว่าพร้อมเบิก" : shared ? "ติดตั้งเป็น Asset ส่วนกลาง" : "เบิกให้พนักงาน"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-slate-700">{message}</p>
    </form>
  );
}
