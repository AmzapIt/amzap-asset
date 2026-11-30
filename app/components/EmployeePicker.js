"use client";

import { useEffect, useId, useRef, useState } from "react";
import { searchEmployees } from "@/lib/employee-search";
import { formatUserDisplayName, groupEmployeesByCompany } from "@/lib/user-display";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-9 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100";

// ช่องเลือกพนักงานแบบพิมพ์ค้นหา (ชื่อจริง ชื่อเล่น หรือรหัสพนักงาน) · แสดงเฉพาะชื่อ แบ่งกลุ่มตามบริษัท
// คงการส่งค่าแบบเดิม: ID เป็น string ผ่าน hidden input (FormData) และ onChange/onSelect ทั้งแบบ controlled/uncontrolled
export default function EmployeePicker({
  name,
  label,
  users,
  value,
  onChange,
  onSelect,
  required = false,
  disabled = false,
  emptyLabel = "ไม่ระบุพนักงาน",
  className = "",
}) {
  const inputId = useId();
  const listId = useId();
  const box = useRef(null);
  const input = useRef(null);
  const [internalId, setInternalId] = useState("");
  const [query, setQuery] = useState(null); // null = ไม่ได้พิมพ์ค้นหา แสดงชื่อที่เลือก
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selectedId = value === undefined ? internalId : String(value ?? "");
  const selectedUser = users.find((user) => String(user.id) === selectedId);
  const selectedText = selectedUser
    ? `${formatUserDisplayName(selectedUser)}${selectedUser.is_active === false ? " (Inactive)" : ""}`
    : selectedId ? `ไม่พบพนักงานในรายการ (ID: ${selectedId})` : "";

  const groups = groupEmployeesByCompany(searchEmployees(users, query ?? ""));
  // รายการเรียงตามที่แสดง ใช้กับลูกศรขึ้นลง · ตัวเลือกว่างอยู่บนสุดเมื่อไม่บังคับ
  const options = [
    ...(!required && !query ? [null] : []),
    ...groups.flatMap((group) => group.users),
  ];

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!box.current?.contains(event.target)) { setOpen(false); setQuery(null); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  function choose(user) {
    const id = user ? String(user.id) : "";
    if (value === undefined) setInternalId(id);
    setQuery(null);
    setOpen(false);
    if (id !== selectedId) {
      onChange?.(id);
      onSelect?.(user ?? null);
    }
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (options.length ? (index + step + options.length) % options.length : 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault(); // อย่าส่งฟอร์มตอนกำลังเลือก
      if (options[active] !== undefined) choose(options[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setQuery(null);
    } else if (event.key === "Tab") {
      setOpen(false);
      setQuery(null);
    }
  }

  const positions = new Map(options.map((user, i) => [user, i])); // ลำดับสำหรับลูกศรขึ้นลง
  const option = (user) => {
    const i = positions.get(user);
    const id = user ? String(user.id) : "";
    return (
      <li key={user ? user.id : "__empty__"} id={`${listId}-${i}`} role="option" aria-selected={id === selectedId}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={() => setActive(i)}
        onClick={() => choose(user)}
        className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-blue-600 text-white" : id === selectedId ? "bg-blue-50" : ""} ${user?.is_active === false && i !== active ? "text-slate-500" : ""}`}>
        {user ? <>{formatUserDisplayName(user)}{user.is_active === false ? " (Inactive)" : ""}</> : <span className={i === active ? "" : "text-slate-500"}>{emptyLabel}</span>}
      </li>
    );
  };

  return (
    <div ref={box} className={`relative block text-sm font-medium text-slate-700 ${className}`}>
      <label htmlFor={inputId}>{label}{required && <span className="text-red-600"> *</span>}</label>
      {name && <input type="hidden" name={name} value={selectedId} />}
      <div className="relative">
        <input
          ref={input}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          required={required}
          disabled={disabled}
          placeholder={required ? "พิมพ์ชื่อหรือเลือกพนักงาน" : emptyLabel}
          value={query ?? selectedText}
          onFocus={() => { setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
          onBlur={() => setQuery(null)} // พิมพ์ค้างแล้วออกจากช่อง → กลับเป็นชื่อที่เลือกไว้
          onKeyDown={onKeyDown}
          className={`${inputClass} font-normal ${selectedUser?.is_active === false && query === null ? "text-slate-500" : "text-slate-900"}`}
        />
        {selectedId && !required && !disabled ? (
          <button type="button" aria-label="ล้างพนักงานที่เลือก" onMouseDown={(event) => event.preventDefault()}
            onClick={() => { choose(null); input.current?.focus(); }}
            className="absolute right-1 top-1/2 mt-0.5 -translate-y-1/2 rounded px-2 py-1 text-slate-400 hover:text-slate-700">✕</button>
        ) : (
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-xs text-slate-400">▾</span>
        )}
      </div>
      {open && !disabled && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 font-normal text-slate-900 shadow-lg">
          {options[0] === null && option(null)}
          {groups.map((group) => (
            <li key={group.company} role="presentation">
              {group.company && <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.company}</p>}
              <ul role="presentation">{group.users.map((user) => option(user))}</ul>
            </li>
          ))}
          {!groups.length && <li className="px-3 py-2 text-sm text-slate-500">ไม่พบพนักงานที่ตรงกับ “{query}”</li>}
        </ul>
      )}
    </div>
  );
}
