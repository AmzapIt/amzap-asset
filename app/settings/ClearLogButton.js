"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readApiResponse } from "@/lib/client-api";

// เคลียร์ Log การใช้งาน: ลบทั้งหมด หรือเฉพาะรายการก่อนวันที่เลือก · ต้องยืนยันก่อนลบ
export default function ClearLogButton({ exportHref }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("before");
  const [before, setBefore] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function clear(event) {
    event.preventDefault();
    if (mode === "before" && !before) { setError("กรุณาเลือกวันที่"); return; }
    const scope = mode === "all" ? "ทั้งหมด" : `ก่อนวันที่ ${before}`;
    if (!window.confirm(`ยืนยันลบ Log ${scope}?\nลบแล้วกู้คืนไม่ได้ (ข้อมูล Asset, Stock และเอกสารไม่ถูกลบ)`)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await readApiResponse(await fetch("/api/activity-log", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "all" ? {} : { before }),
      }));
      setMessage(`ลบแล้ว ${data.removed} รายการ`);
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e.message || "เคลียร์ Log ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <a href={exportHref} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Export Excel
        </a>
        <button type="button" onClick={() => { setOpen((v) => !v); setError(""); setMessage(""); }}
          className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
          เคลียร์ Log
        </button>
        {message && <span role="status" className="text-sm text-emerald-700">{message}</span>}
      </div>
      {open && (
        <form onSubmit={clear} className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
          <p className="text-red-800">ลบเฉพาะ Log การใช้งาน ข้อมูลจริงไม่ถูกลบ · แนะนำให้ Export Excel เก็บไว้ก่อน</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "before"} onChange={() => setMode("before")} />
              ลบรายการก่อนวันที่
              <input type="date" value={before} onChange={(e) => setBefore(e.target.value)} disabled={mode !== "before"}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1" />
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "all"} onChange={() => setMode("all")} />
              ลบทั้งหมด
            </label>
          </div>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
              {busy ? "กำลังลบ…" : "ลบ Log"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-slate-700 hover:bg-white">ยกเลิก</button>
          </div>
        </form>
      )}
    </div>
  );
}
