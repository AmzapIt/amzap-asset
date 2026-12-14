"use client";

import { useEffect, useState } from "react";

// ตอนลงทะเบียน Asset ที่ไม่ใช่หมวด IT: เลือกว่าใช้งานอยู่แล้ว (ส่วนกลาง ณ สถานที่) หรือเก็บในคลัง
// value = { placement: "in_use" | "stock", installLocationId, responsibleDepartmentId }
export default function AssetPlacementFields({ value, onChange, inputClass }) {
  const [lookups, setLookups] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(["locations", "departments"].map(async (kind) => {
      const response = await fetch(`/api/master/${kind}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "โหลดข้อมูลไม่สำเร็จ");
      return (data.rows || []).filter((row) => row.is_active);
    }))
      .then(([locations, departments]) => setLookups({ locations, departments }))
      .catch((e) => { if (e.name !== "AbortError") setError(e.message); });
    return () => controller.abort();
  }, []);

  const set = (patch) => onChange({ ...value, ...patch });
  const inUse = value.placement === "in_use";

  return (
    <section className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-xl font-semibold text-gray-800">สถานที่</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">สถานะตอนลงทะเบียน</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["in_use", "ใช้งานอยู่แล้ว", "ติดตั้ง/ใช้งานอยู่ที่สถานที่จริง เป็นของส่วนกลาง"],
            ["stock", "เก็บในคลัง", "ยังไม่ได้ใช้งาน เข้าคลัง IT เป็น In Stock ไว้มอบหมายภายหลัง"],
          ].map(([option, label, hint]) => (
            <label key={option} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${value.placement === option ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
              <input type="radio" name="placement" value={option} checked={value.placement === option} onChange={() => set({ placement: option })} className="mt-1" />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-slate-500">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

      {inUse && (
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <label className="block">
            <span className="mb-2 block font-medium">สถานที่ติดตั้ง <span className="text-red-600">*</span></span>
            <select required value={value.installLocationId} onChange={(e) => set({ installLocationId: e.target.value })} disabled={!lookups} className={inputClass}>
              <option value="">{lookups ? "-- เลือกสถานที่ --" : "กำลังโหลด..."}</option>
              {lookups?.locations.map((row) => <option key={row.id} value={row.id}>{row.label || row.name}</option>)}
            </select>
            <span className="mt-1 block text-xs text-slate-500">ถ้ายังไม่มีสถานที่ เพิ่มได้ที่ Settings › Master Data › สถานที่</span>
          </label>
          <label className="block">
            <span className="mb-2 block font-medium">แผนกที่ดูแล</span>
            <select value={value.responsibleDepartmentId} onChange={(e) => set({ responsibleDepartmentId: e.target.value })} disabled={!lookups} className={inputClass}>
              <option value="">ไม่ระบุ</option>
              {lookups?.departments.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
        </div>
      )}
    </section>
  );
}
