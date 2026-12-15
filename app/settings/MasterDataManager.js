"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MASTER_KINDS, masterConfig } from "@/lib/master-config";
import AssetSubtypeManager from "./AssetSubtypeManager";
import { FORM_TYPES, formTypeLabel } from "@/lib/asset-categories";

// แท็บ Master Data ใน Settings: เมนูประเภทด้านซ้าย, ตารางด้านขวา, แก้ไขในแผงด้านข้าง
// ไม่มีการลบ มีแค่ปิดใช้งาน เพื่อไม่ให้ข้อมูลเก่าที่อ้างถึงเสีย

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const LONG_FIELDS = new Set(["description", "address", "notes"]);

const usageText = (usage = []) => {
  const parts = usage.filter((item) => item.count > 0).map((item) => `${item.count} ${item.label}`);
  return parts.length ? parts.join(" · ") : "ไม่มี";
};
const usageTotal = (usage = []) => usage.reduce((sum, item) => sum + item.count, 0);
// ค่าที่แสดงในตาราง · หมวดเก็บเป็นรหัส (it/machinery/office) จึงแปลงเป็นชื่อ
const cellValue = (row, key) => (key === "form_type" ? formTypeLabel(row.form_type)
  : key === "is_stock" ? (row.is_stock ? "✓ คลัง" : "")
  : key === "default_stock_name" ? (row.default_stock_name || "คลัง IT")
  : row[key]);

export default function MasterDataManager({ kind, counts = {}, canEdit = false, canEditSubtypes = false }) {
  const kindLabel = Object.fromEntries(MASTER_KINDS)[kind];

  return (
    <section className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="ประเภทข้อมูลหลัก" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">ข้อมูลหลัก</p>
        <ul className="flex gap-1 overflow-x-auto lg:flex-col">
          {MASTER_KINDS.map(([value, label]) => (
            <li key={value} className="shrink-0">
              <Link href={`/settings?tab=master&kind=${value}`} aria-current={kind === value ? "page" : undefined}
                className={`flex items-center justify-between gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium ${
                  kind === value ? "bg-blue-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                {label}
                {counts[value] != null && <span className={`text-xs ${kind === value ? "text-blue-100" : "text-slate-400"}`}>{counts[value]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        {kind === "asset_subtypes"
          ? <><h2 className="mb-4 text-xl font-bold">{kindLabel}</h2><AssetSubtypeManager canEdit={canEditSubtypes} /></>
          : <MasterTable key={kind} kind={kind} title={kindLabel} canEdit={canEdit} />}
      </div>
    </section>
  );
}

function MasterTable({ kind, title, canEdit }) {
  const config = masterConfig[kind];
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editor, setEditor] = useState(null);
  const [original, setOriginal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/master/${kind}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "โหลดข้อมูลไม่สำเร็จ");
        setRows(data.rows || []);
      })
      .catch((e) => { if (e.name !== "AbortError") setLoadError(e.message || "โหลดข้อมูลไม่สำเร็จ"); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [kind]);

  // หมวด Asset เลือกคลังเริ่มต้นจากสถานที่ที่เป็นคลัง
  const [stocks, setStocks] = useState([]);
  useEffect(() => {
    if (kind !== "asset_categories") return undefined;
    const controller = new AbortController();
    fetch("/api/master/locations", { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "โหลดคลังไม่สำเร็จ");
        setStocks((data.rows || []).filter((row) => row.is_stock && row.is_active));
      })
      .catch((e) => { if (e.name !== "AbortError") setLoadError(e.message || "โหลดคลังไม่สำเร็จ"); });
    return () => controller.abort();
  }, [kind]);

  // ประเภท Asset เลือกหมวดจาก Master หมวด Asset
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    if (kind !== "asset_types") return undefined;
    const controller = new AbortController();
    fetch("/api/master/asset_categories", { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "โหลดหมวดไม่สำเร็จ");
        setCategories(data.rows || []);
      })
      .catch((e) => { if (e.name !== "AbortError") setLoadError(e.message || "โหลดหมวดไม่สำเร็จ"); });
    return () => controller.abort();
  }, [kind]);

  // ปิด panel ด้วย Escape
  useEffect(() => {
    if (!editor) return undefined;
    const close = (event) => { if (event.key === "Escape" && !busy) setEditor(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [editor, busy]);

  // สถานที่: ห้องอยู่ใต้สาขา (parent_id) แสดงต่อจากสาขาของตัวเอง
  const isLocations = kind === "locations";
  const isAssetTypes = kind === "asset_types";
  const isCategories = kind === "asset_categories";
  const sites = rows.filter((row) => !row.parent_id);
  const siteName = (id) => sites.find((site) => String(site.id) === String(id))?.name;
  const labelOf = (row) => (row.parent_id ? `${siteName(row.parent_id) ?? ""} › ${row.name}` : row.name);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => (showInactive || row.is_active) &&
      (!term || [...Object.keys(config.fields).map((field) => row[field]), row.label]
        .some((value) => String(value ?? "").toLowerCase().includes(term))));
  }, [rows, search, showInactive, config]);
  const inactiveCount = rows.filter((row) => !row.is_active).length;

  function open(row) {
    const fields = Object.fromEntries(Object.keys(config.fields).map((field) => [field, row?.[field] ?? ""]));
    const next = { ...fields, is_active: row ? row.is_active : true, ...(row ? { id: String(row.id) } : {}),
      ...(isLocations ? { parent_id: row?.parent_id == null ? "" : String(row.parent_id), is_stock: row?.is_stock === true } : {}),
      ...(isAssetTypes ? { category_id: row?.category_id == null ? "" : String(row.category_id) } : {}),
      ...(isCategories ? { form_type: row?.form_type ?? "general",
        default_stock_location_id: row?.default_stock_location_id == null ? "" : String(row.default_stock_location_id) } : {}) };
    setEditor(next);
    setOriginal(row ?? null);
    setError("");
    setMessage("");
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/master/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editor),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      const saved = { ...data.row, usage: original?.usage ?? [] };
      if (isCategories) {
        const stock = stocks.find((item) => String(item.id) === String(saved.default_stock_location_id));
        saved.default_stock_name = stock ? (stock.label || stock.name) : "";
      }
      if (isAssetTypes) {
        // API คืนเฉพาะ category_id จึงเติมชื่อหมวดจากรายการที่โหลดไว้
        const category = categories.find((item) => String(item.id) === String(saved.category_id));
        saved.category_name = category?.name ?? "";
        saved.form_type = category?.form_type;
      }
      if (isLocations) saved.label = labelOf(saved);
      setRows((previous) => [...previous.filter((row) => String(row.id) !== String(saved.id)), saved]
        .sort((a, b) => String(a.label ?? a.name).localeCompare(String(b.label ?? b.name), "th")));
      setEditor(null);
      setMessage(`บันทึก "${saved.name}" แล้ว`);
    } catch (e) {
      setError(e.message || "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const prefixChanged = kind === "asset_types" && original && editor?.prefix !== original.prefix && usageTotal(original.usage) > 0;
  // เปลี่ยนแบบฟอร์มของหมวดที่มีประเภทอยู่แล้ว: ข้อมูลเดิมไม่หาย แต่ช่องที่แสดงจะเปลี่ยน
  const formTypeChanged = isCategories && original && editor?.form_type !== original.form_type && usageTotal(original.usage) > 0;
  const deactivating = original?.is_active && editor && !editor.is_active && usageTotal(original.usage) > 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {canEdit && (
          <button type="button" onClick={() => open(null)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            + เพิ่ม{title}
          </button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา…" aria-label={`ค้นหา${title}`}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-72" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          แสดงที่ปิดใช้งาน{inactiveCount ? ` (${inactiveCount})` : ""}
        </label>
        {message && <span role="status" className="text-sm text-emerald-700">{message}</span>}
      </div>

      {loadError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}

      {/* คอมพิวเตอร์: ตาราง · มือถือ: การ์ด */}
      <div className="mt-4 hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {config.listFields.map((field) => <th key={field.key} scope="col" className="whitespace-nowrap px-3 py-2">{field.label}</th>)}
              <th scope="col" className="whitespace-nowrap px-3 py-2">ใช้งานอยู่</th>
              <th scope="col" className="px-3 py-2">สถานะ</th>
              {canEdit && <th scope="col" className="px-3 py-2"><span className="sr-only">แก้ไข</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((row) => (
              <tr key={row.id} className={row.is_active ? "hover:bg-slate-50" : "bg-slate-50/60 text-slate-500"}>
                {config.listFields.map((field) => (
                  <td key={field.key} className={`px-3 py-2 ${isLocations && field.key === "name" && row.parent_id ? "pl-8" : ""}`}>
                    {isLocations && field.key === "name" && row.parent_id && <span aria-hidden="true" className="mr-1 text-slate-400">└</span>}
                    {cellValue(row, field.key) || <span className="text-slate-300">-</span>}
                    {isLocations && field.key === "name" && !row.parent_id && sites.length < rows.length && <span className="ml-2 text-xs text-slate-400">สาขา</span>}
                  </td>
                ))}
                <td className="whitespace-nowrap px-3 py-2 text-slate-600">{usageText(row.usage)}</td>
                <td className="whitespace-nowrap px-3 py-2"><Status active={row.is_active} /></td>
                {canEdit && <td className="px-3 py-2 text-right"><button type="button" onClick={() => open(row)} className="font-medium text-blue-700 hover:underline">แก้ไข</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 space-y-2 md:hidden">
        {visible.map((row) => (
          <li key={row.id} className="rounded-xl border border-slate-200 p-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{isLocations ? labelOf(row) : row.name}</p>
                <p className="text-slate-500">{config.listFields.filter((f) => f.key !== "name" && row[f.key]).map((f) => cellValue(row, f.key)).join(" · ")}</p>
                <p className="mt-1 text-xs text-slate-500">ใช้งานอยู่: {usageText(row.usage)}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <Status active={row.is_active} />
                {canEdit && <button type="button" onClick={() => open(row)} className="font-medium text-blue-700">แก้ไข</button>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!loading && !loadError && !visible.length && (
        <p className="py-8 text-center text-sm text-slate-500">{search ? "ไม่พบรายการ" : "ยังไม่มีข้อมูล"}</p>
      )}
      {loading && <p className="py-8 text-center text-sm text-slate-500">กำลังโหลด…</p>}

      {editor && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="master-editor-title">
          <button type="button" aria-label="ปิด" onClick={() => !busy && setEditor(null)} className="absolute inset-0 bg-slate-950/40" />
          <form onSubmit={save} className="relative flex h-full w-full flex-col overflow-y-auto bg-white p-5 shadow-2xl sm:max-w-md">
            <div className="flex items-center justify-between">
              <h3 id="master-editor-title" className="text-lg font-bold">{editor.id ? `แก้ไข${title}` : `เพิ่ม${title}`}</h3>
              <button type="button" onClick={() => setEditor(null)} disabled={busy} className="rounded-lg px-2 py-1 text-xl text-slate-500 hover:bg-slate-100" aria-label="ปิด">✕</button>
            </div>
            <div className="mt-5 space-y-4">
              {isLocations && (
                <label className="block text-sm font-medium text-slate-700">
                  อยู่ในสาขา
                  <select className={inputClass} value={editor.parent_id ?? ""} onChange={(e) => setEditor({ ...editor, parent_id: e.target.value })}>
                    <option value="">ไม่มี (เป็นสาขา / สถานที่หลัก)</option>
                    {sites.filter((site) => site.is_active && String(site.id) !== String(editor.id ?? "")).map((site) => (
                      <option key={site.id} value={site.id}>{site.name}</option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">เลือกสาขาเมื่อเป็นห้อง เช่น ห้องประชุม ห้อง Server · ใช้กับ Asset ส่วนกลาง</span>
                </label>
              )}
              {isAssetTypes && (
                <label className="block text-sm font-medium text-slate-700">
                  หมวด *
                  <select required className={inputClass} value={editor.category_id ?? ""} onChange={(e) => setEditor({ ...editor, category_id: e.target.value })}>
                    <option value="">-- เลือกหมวด --</option>
                    {categories.filter((category) => category.is_active || String(category.id) === String(editor.category_id)).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name} ({formTypeLabel(category.form_type)}){category.is_active ? "" : " · ปิดใช้งาน"}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">เพิ่มหรือแก้หมวดได้ที่เมนู “หมวด Asset”</span>
                </label>
              )}
              {isCategories && (
                <label className="block text-sm font-medium text-slate-700">
                  แบบฟอร์ม *
                  <select className={inputClass} value={editor.form_type ?? "general"} onChange={(e) => setEditor({ ...editor, form_type: e.target.value })}>
                    {FORM_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">{FORM_TYPES.find((type) => type.value === (editor.form_type ?? "general"))?.hint}</span>
                </label>
              )}
              {isCategories && (
                <label className="block text-sm font-medium text-slate-700">
                  คลังเริ่มต้น
                  <select className={inputClass} value={editor.default_stock_location_id ?? ""} onChange={(e) => setEditor({ ...editor, default_stock_location_id: e.target.value })}>
                    <option value="">คลัง IT</option>
                    {stocks.map((stock) => <option key={stock.id} value={stock.id}>{stock.label || stock.name}</option>)}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">ตอนรับของเข้าและรับคืน ระบบเลือกคลังนี้ไว้ให้ เปลี่ยนเองได้ · เพิ่มคลังได้ที่เมนู “สถานที่” (ติ๊ก “เป็นคลัง”)</span>
                </label>
              )}
              {isLocations && (
                <label className="flex items-start gap-2 text-sm font-medium text-slate-700">
                  <input type="checkbox" className="mt-1" checked={editor.is_stock === true} onChange={(e) => setEditor({ ...editor, is_stock: e.target.checked })} />
                  <span>
                    เป็นคลัง
                    <span className="block text-xs font-normal text-slate-500">เก็บของที่ยังไม่ได้ใช้ (In Stock) เช่น คลัง IT ห้องช่าง คลังเก็บของ · มอบหมายและรับคืนผ่านคลังได้</span>
                  </span>
                </label>
              )}
              {Object.entries(config.fields).map(([field, max]) => {
                const required = field === "name" || (kind === "asset_types" && field === "prefix");
                const props = {
                  className: inputClass, maxLength: max, required, value: editor[field] ?? "",
                  onChange: (e) => setEditor({ ...editor, [field]: kind === "asset_types" && field === "prefix" ? e.target.value.toUpperCase() : e.target.value }),
                };
                return (
                  <label key={field} className="block text-sm font-medium text-slate-700">
                    {config.fieldLabels?.[field] ?? field}{required && " *"}
                    {LONG_FIELDS.has(field) ? <textarea rows={3} {...props} maxLength={Math.min(max, 2000)} /> : <input {...props} />}
                  </label>
                );
              })}
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={editor.is_active} onChange={(e) => setEditor({ ...editor, is_active: e.target.checked })} />
                เปิดใช้งาน
              </label>
              {original && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">ใช้อยู่กับ: {usageText(original.usage)}</p>}
              {prefixChanged && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  รหัส Asset ที่ออกไปแล้วจะไม่เปลี่ยนตาม Prefix ใหม่ Prefix ใหม่มีผลกับเครื่องที่เพิ่มหลังจากนี้เท่านั้น
                </p>
              )}
              {formTypeChanged && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  เปลี่ยนแบบฟอร์มแล้ว ข้อมูลเดิมยังอยู่ครบ แต่หน้าเพิ่ม/แก้ไข/รายละเอียดของ Asset ในหมวดนี้จะแสดงช่องตามแบบฟอร์มใหม่
                </p>
              )}
              {deactivating && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  ปิดใช้งานแล้ว ข้อมูลเดิมยังอยู่ครบ แต่จะเลือกรายการนี้ในฟอร์มใหม่ไม่ได้
                </p>
              )}
              {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            </div>
            <div className="mt-auto flex gap-2 pt-6">
              <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-slate-900 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
                {busy ? "กำลังบันทึก…" : "บันทึก"}
              </button>
              <button type="button" onClick={() => setEditor(null)} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2.5">ยกเลิก</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function Status({ active }) {
  return active
    ? <span className="inline-flex items-center gap-1 text-emerald-700"><span aria-hidden="true">●</span>ใช้งาน</span>
    : <span className="inline-flex items-center gap-1 text-slate-500"><span aria-hidden="true">○</span>ปิดใช้งาน</span>;
}
