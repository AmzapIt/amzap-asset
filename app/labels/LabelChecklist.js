"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { codeParts, filterLabelAssets, groupLabelAssets, labelDone } from "@/lib/label-checklist";

const UNDO_SECONDS = 20;
const selectClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3";

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value));
}

function statusText(asset) {
  if (!labelDone(asset)) return "ยังไม่ติด";
  const when = formatDate(asset.last_printed_at);
  return `${asset.has_existing_label && asset.print_count === 1 ? "มีสติ๊กเกอร์เดิม" : "ติดแล้ว"}${when ? ` · ${when}` : ""}`;
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "บันทึกไม่สำเร็จ กรุณาลองใหม่");
  return data;
}

// เช็กลิสต์ติดสติ๊กเกอร์: พิมพ์รหัสบนเครื่องพิมพ์ label ทีละป้าย ติดแล้วกดบันทึกทีละเครื่อง
export default function LabelChecklist({ initialAssets, onlyIds = [], source = null, backHref = null }) {
  const [assets, setAssets] = useState(initialAssets);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("__active__");
  const [labelFilter, setLabelFilter] = useState(onlyIds.length ? "all" : "todo");
  const [limitIds, setLimitIds] = useState(onlyIds);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState(null);
  const undoTimer = useRef(null);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const types = useMemo(() => [...new Set(assets.map((a) => a.asset_type).filter(Boolean))].sort(), [assets]);
  const locations = useMemo(() => [...new Set(assets.map((a) => a.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th")), [assets]);
  const statuses = useMemo(() => [...new Set(assets.map((a) => a.status).filter(Boolean))].sort(), [assets]);
  const filters = { search, type, location, status, labelFilter, onlyIds: limitIds };
  const visible = filterLabelAssets(assets, filters);
  const groups = groupLabelAssets(visible);
  const todoCount = filterLabelAssets(assets, { ...filters, labelFilter: "todo" }).length;
  const limitSet = new Set(limitIds);
  const limitAllDone = limitIds.length > 0 && assets.filter((a) => limitSet.has(a.id)).every(labelDone);

  function applyResult(rows) {
    const byId = new Map(rows.map((row) => [row.id, row]));
    setAssets((current) => current.map((asset) => {
      const row = byId.get(asset.id);
      return row ? { ...asset, ...row } : asset;
    }));
  }

  async function record(asset, source) {
    if (busyId) return;
    setBusyId(asset.id);
    setError("");
    const requestId = crypto.randomUUID();
    try {
      const data = await readJson(await fetch("/api/asset-labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetIds: [asset.id], requestId, source }),
      }));
      applyResult(data.assets ?? []);
      clearTimeout(undoTimer.current);
      setUndo({ requestId, asset, source });
      undoTimer.current = setTimeout(() => setUndo(null), UNDO_SECONDS * 1000);
    } catch (e) {
      setError(`${asset.asset_code}: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  }

  async function revert() {
    if (!undo || busyId) return;
    const { requestId, asset } = undo;
    setBusyId(asset.id);
    setError("");
    try {
      const data = await readJson(await fetch("/api/asset-labels", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      }));
      // ไม่มีแถวกลับมา = ไม่มีประวัติเหลือ กลับเป็น "ยังไม่ติด"
      const rows = data.assets ?? [];
      applyResult(rows.length ? rows : [{ id: asset.id, print_count: 0, has_existing_label: false, last_printed_at: null }]);
      clearTimeout(undoTimer.current);
      setUndo(null);
    } catch (e) {
      setError(`${asset.asset_code}: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">รายการเครื่อง</h2>
          <p className="text-sm text-slate-600">ยังไม่ติด <strong className="text-lg text-slate-900">{todoCount}</strong> เครื่อง (ตามตัวกรอง)</p>
        </div>
        {limitIds.length > 0 && (
          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-sm ${limitAllDone ? "bg-emerald-50 text-emerald-900" : "bg-blue-50 text-blue-900"}`}>
            <p className="flex flex-wrap items-center gap-2">
              {limitAllDone && <strong>✓ ติดครบแล้ว ·</strong>}
              แสดงเฉพาะ {limitIds.length} {source === "receive" ? "ชิ้นที่เพิ่งรับเข้า" : "เครื่องที่เพิ่งมอบจากหน้าเตรียมพนักงาน"}
              <button type="button" onClick={() => { setLimitIds([]); setLabelFilter("todo"); }} className="font-semibold underline">ดูทุกเครื่อง</button>
            </p>
            {backHref && (
              <Link href={backHref} className={`min-h-11 rounded-lg px-4 py-2.5 font-semibold ${limitAllDone ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border border-blue-300 bg-white text-blue-900 hover:bg-blue-100"}`}>
                ← กลับไปหน้า Asset
              </Link>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-1">ค้นหา
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="รหัส ชื่อผู้ถือ รุ่น" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3" />
          </label>
          <label className="text-sm font-medium text-slate-700">การติดสติ๊กเกอร์
            <select value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)} className={selectClass}>
              <option value="todo">ยังไม่ติด</option><option value="done">ติดแล้ว</option><option value="all">ทั้งหมด</option>
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">สถานที่
            <select value={location} onChange={(e) => setLocation(e.target.value)} className={selectClass}>
              <option value="">ทุกสถานที่</option>{locations.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">ประเภท
            <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
              <option value="">ทุกประเภท</option>{types.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">สถานะ Asset
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
              <option value="__active__">ใช้งานอยู่ (ไม่รวมเลิกใช้)</option><option value="">ทุกสถานะ</option>
              {statuses.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </section>

      {groups.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          {labelFilter === "todo" ? "✓ ไม่มีเครื่องที่ยังไม่ติดสติ๊กเกอร์ตามตัวกรองนี้" : "ไม่พบรายการ"}
        </p>
      )}

      {groups.map((group) => (
        <section key={group.location ?? "__none__"} className="space-y-3">
          <h2 className="sticky top-0 z-10 rounded-lg bg-slate-50/95 py-2 text-base font-bold text-slate-800 backdrop-blur">
            {group.location || "ไม่ระบุสถานที่"} <span className="font-normal text-slate-500">· {group.count} เครื่อง</span>
          </h2>
          {group.holders.map(({ holder, assets: list }) => (
            <div key={holder ?? "__none__"} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <p className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">{holder || "ไม่มีผู้ถือ"}</p>
              <ul className="divide-y divide-slate-100">
                {list.map((asset) => {
                  const done = labelDone(asset);
                  return (
                    <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-mono text-2xl font-bold tracking-wide text-slate-900" aria-label={asset.asset_code}>
                          {codeParts(asset.asset_code).map((part, index) => (
                            <span key={index}>{index > 0 && <span className="px-1 text-slate-300" aria-hidden="true">-</span>}{part}</span>
                          ))}
                        </p>
                        <p className="mt-0.5 text-sm text-slate-600">
                          {[asset.asset_type, [asset.brand, asset.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ") || asset.asset_name || "-"}
                        </p>
                        <p className={`mt-0.5 text-xs ${done ? "text-emerald-700" : "text-slate-400"}`}>{statusText(asset)}</p>
                      </div>
                      {!done ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" disabled={Boolean(busyId)} onClick={() => record(asset, "existing")}
                            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                            มีสติ๊กเกอร์เดิมแล้ว
                          </button>
                          <button type="button" disabled={Boolean(busyId)} onClick={() => record(asset, "print")}
                            className="min-h-11 rounded-lg bg-emerald-600 px-5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                            {busyId === asset.id ? "กำลังบันทึก…" : "✓ ติดแล้ว"}
                          </button>
                        </div>
                      ) : (
                        <button type="button" disabled={Boolean(busyId)} onClick={() => record(asset, "print")}
                          className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                          {busyId === asset.id ? "กำลังบันทึก…" : "ติดป้ายใหม่อีกครั้ง"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}

      {undo && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-slate-900 p-4 text-sm text-white shadow-2xl">
          <span>{undo.asset.asset_code}: บันทึก{undo.source === "existing" ? "ว่ามีสติ๊กเกอร์เดิม" : "ว่าติดแล้ว"}</span>
          <button type="button" onClick={revert} disabled={Boolean(busyId)} className="font-semibold text-amber-300 underline disabled:opacity-50">ยกเลิก</button>
        </div>
      )}
    </div>
  );
}
