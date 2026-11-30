"use client";

import { useEffect, useId, useRef, useState } from "react";
import { filterStockItems, groupStockItems } from "@/lib/stock-search";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-9 text-sm font-normal text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100";

// ช่องเลือกของจากคลังแบบพิมพ์ค้นหา แบ่งกลุ่มตามประเภท
// items: [{ id, group, title, detail, note, search }] · search เป็นตัวพิมพ์เล็กแล้ว
// value: id ที่เลือก ("" = ยังไม่เลือก) · ถ้า clearOnSelect ช่องจะว่างหลังเลือก เพื่อเลือกชิ้นถัดไปต่อได้
export default function StockPicker({ label, items, value = "", onChange, placeholder, disabled = false, clearOnSelect = false, emptyText = "ไม่มีรายการในคลัง" }) {
  const inputId = useId();
  const listId = useId();
  const box = useRef(null);
  const [query, setQuery] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = items.find((item) => item.id === value);
  const groups = groupStockItems(filterStockItems(items, query));
  const options = groups.flatMap((group) => group.items);
  const positions = new Map(options.map((item, i) => [item.id, i]));

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!box.current?.contains(event.target)) { setOpen(false); setQuery(null); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  function choose(item) {
    setQuery(null);
    setOpen(false);
    setActive(0);
    onChange?.(item.id);
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (options.length ? (i + step + options.length) % options.length : 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false); setQuery(null);
    } else if (event.key === "Tab") {
      setOpen(false); setQuery(null);
    }
  }

  const shown = query ?? (selected && !clearOnSelect ? [selected.title, selected.detail].filter(Boolean).join(" · ") : "");

  return (
    <div ref={box} className="relative block text-sm font-medium text-slate-700">
      {label && <label htmlFor={inputId}>{label}</label>}
      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={items.length ? placeholder : emptyText}
          value={shown}
          onFocus={() => { setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
          onBlur={() => setQuery(null)}
          onKeyDown={onKeyDown}
          className={inputClass}
        />
        <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-xs text-slate-400">▾</span>
      </div>
      {open && !disabled && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 font-normal text-slate-900 shadow-lg">
          {groups.map((group) => (
            <li key={group.group} role="presentation">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.group} ({group.items.length})</p>
              <ul role="presentation">
                {group.items.map((item) => {
                  const i = positions.get(item.id);
                  const on = i === active;
                  return (
                    <li key={item.id} id={`${listId}-${i}`} role="option" aria-selected={item.id === value}
                      onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(item)}
                      className={`flex cursor-pointer flex-wrap items-baseline gap-x-3 px-3 py-2 text-sm ${on ? "bg-blue-600 text-white" : item.id === value ? "bg-blue-50" : ""}`}>
                      <span className="font-semibold">{item.title}</span>
                      <span className={`min-w-0 flex-1 ${on ? "text-blue-50" : "text-slate-600"}`}>{item.detail}</span>
                      {item.note && <span className={`text-xs ${on ? "text-blue-100" : "text-slate-400"}`}>{item.note}</span>}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {!options.length && <li className="px-3 py-2 text-sm text-slate-500">{items.length ? `ไม่พบรายการที่ตรงกับ “${query}”` : emptyText}</li>}
        </ul>
      )}
    </div>
  );
}
