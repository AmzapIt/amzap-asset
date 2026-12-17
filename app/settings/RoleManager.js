"use client";

import { useMemo, useState } from "react";
import { ADMIN_ONLY_PERMISSIONS, ADMIN_ROLE, PERMISSIONS, PERMISSION_KEYS } from "@/lib/permissions";

// แท็บ "Role และสิทธิ์" ใน Settings: ตาราง role × สิทธิ์ ติ๊กแล้วกดบันทึกครั้งเดียว
// Admin ได้ทุกสิทธิ์เสมอ (ช่องติ๊กล็อกไว้) · สิทธิ์จัดการบัญชีผู้ใช้ให้ได้เฉพาะ Admin
// สิทธิ์มีผลกับทุกบัญชีที่ใช้ role นั้นทันที (เมนูด้านซ้ายอัปเดตเมื่อโหลดหน้าใหม่)

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const buttonClass = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primaryClass = "min-h-10 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50";

// กลุ่มสิทธิ์ตามลำดับใน catalog
const GROUPS = PERMISSION_KEYS.reduce((groups, key) => {
  const { group } = PERMISSIONS[key];
  const last = groups.at(-1);
  if (last?.name === group) last.keys.push(key);
  else groups.push({ name: group, keys: [key] });
  return groups;
}, []);

const isAdmin = (role) => role.name === ADMIN_ROLE;
const lockedCell = (role, key) => isAdmin(role) || ADMIN_ONLY_PERMISSIONS.includes(key);
const sameSet = (a, b) => a.length === b.length && a.every((key) => b.includes(key));

async function send(url, method, body) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) throw new Error(data.error || "ไม่สามารถดำเนินการได้ กรุณาลองใหม่");
  return data;
}

export default function RoleManager({ initialRoles }) {
  const [roles, setRoles] = useState(initialRoles);
  // draft: { [roleId]: string[] } สิทธิ์ที่ติ๊กไว้แต่ยังไม่บันทึก
  const [draft, setDraft] = useState({});
  const [panel, setPanel] = useState(null); // { mode: "create" } | { mode: "edit", role }
  const [form, setForm] = useState({ name: "", description: "", copyFrom: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const current = (role) => draft[role.id] ?? role.permissions;
  const dirty = useMemo(
    () => roles.filter((role) => draft[role.id] && !sameSet(draft[role.id], role.permissions)),
    [roles, draft],
  );

  async function reload() {
    const data = await send("/api/roles", "GET");
    setRoles(data.roles);
    return data.roles;
  }

  function toggle(role, keys, checked) {
    const keep = new Set(current(role));
    for (const key of keys) {
      if (lockedCell(role, key)) continue;
      if (checked) keep.add(key);
      else keep.delete(key);
    }
    setDraft((prev) => ({ ...prev, [role.id]: PERMISSION_KEYS.filter((key) => keep.has(key)) }));
    setMessage("");
  }

  async function saveAll() {
    if (!dirty.length || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const saved = [];
    try {
      for (const role of dirty) {
        await send(`/api/roles/${role.id}`, "PATCH", { permissions: draft[role.id] });
        saved.push(role.name);
      }
      setDraft({});
      setMessage(`บันทึกสิทธิ์ของ ${saved.join(", ")} แล้ว`);
    } catch (err) {
      setError(`${saved.length ? `บันทึก ${saved.join(", ")} แล้ว แต่ ` : ""}${err.message}`);
    } finally {
      await reload().catch(() => {});
      setBusy(false);
    }
  }

  function openCreate() {
    setPanel({ mode: "create" });
    setForm({ name: "", description: "", copyFrom: roles.find((role) => role.name === "Read-only")?.id ?? "" });
    setError("");
    setMessage("");
  }

  function openEdit(role) {
    setPanel({ mode: "edit", role });
    setForm({ name: role.name, description: role.description ?? "", copyFrom: "" });
    setError("");
    setMessage("");
  }

  async function submitPanel(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (panel.mode === "create") {
        const source = roles.find((role) => role.id === form.copyFrom);
        const permissions = source ? source.permissions.filter((key) => !ADMIN_ONLY_PERMISSIONS.includes(key)) : [];
        await send("/api/roles", "POST", { name: form.name, description: form.description, permissions });
        setMessage(`เพิ่ม Role ${form.name.trim()} แล้ว ติ๊กสิทธิ์ในตารางแล้วกดบันทึก`);
      } else {
        await send(`/api/roles/${panel.role.id}`, "PATCH", { name: form.name, description: form.description });
        setMessage(`แก้ไข Role ${form.name.trim()} แล้ว`);
      }
      setPanel(null);
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(role) {
    if (busy || !window.confirm(`ลบ Role ${role.name}?`)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await send(`/api/roles/${role.id}`, "DELETE");
      setDraft((prev) => {
        const next = { ...prev };
        delete next[role.id];
        return next;
      });
      setMessage(`ลบ Role ${role.name} แล้ว`);
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Role และสิทธิ์</h2>
          <p className="mt-1 text-sm text-slate-600">
            ติ๊กว่าแต่ละ Role ทำอะไรได้ แล้วกดบันทึก · มีผลกับทุกบัญชีที่ใช้ Role นั้นทันที · กำหนด Role ให้บัญชีได้ที่แท็บ &quot;บัญชีผู้ใช้&quot;
          </p>
        </div>
        <button type="button" onClick={openCreate} disabled={busy} className={primaryClass}>+ เพิ่ม Role</button>
      </div>

      {panel && (
        <form onSubmit={submitPanel} className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">{panel.mode === "create" ? "เพิ่ม Role" : `แก้ไข Role ${panel.role.name}`}</h3>
          <label className="text-sm font-medium">ชื่อ Role
            <input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} placeholder="เช่น หัวหน้าแผนก" />
          </label>
          <label className="text-sm font-medium">คำอธิบาย (ไม่บังคับ)
            <input maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </label>
          {panel.mode === "create" && (
            <label className="text-sm font-medium">เริ่มจากสิทธิ์ของ
              <select value={form.copyFrom} onChange={(e) => setForm({ ...form, copyFrom: e.target.value })} className={inputClass}>
                <option value="">ไม่มีสิทธิ์เลย</option>
                {roles.filter((role) => !isAdmin(role)).map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </label>
          )}
          {panel.mode === "edit" && panel.role.account_count > 0 && form.name.trim() !== panel.role.name && (
            <p className="self-end text-sm text-amber-800">บัญชี {panel.role.account_count} บัญชีที่ใช้ Role นี้จะเปลี่ยนชื่อ Role ตามอัตโนมัติ</p>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} className={primaryClass}>{busy ? "กำลังบันทึก..." : "บันทึก"}</button>
            <button type="button" disabled={busy} onClick={() => setPanel(null)} className={buttonClass}>ยกเลิก</button>
          </div>
        </form>
      )}

      {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-3 py-3 text-left font-semibold">สิทธิ์</th>
              {roles.map((role) => (
                <th key={role.id} scope="col" className="min-w-32 px-3 py-3 text-center align-top font-semibold">
                  <div>{role.name}</div>
                  <div className="mt-0.5 text-xs font-normal text-slate-500">
                    {role.account_count} บัญชี{role.description ? ` · ${role.description}` : ""}
                  </div>
                  {!isAdmin(role) && (
                    <div className="mt-2 flex justify-center gap-2 text-xs font-normal">
                      <button type="button" disabled={busy} onClick={() => openEdit(role)} className="text-blue-700 hover:underline disabled:opacity-50">แก้ชื่อ</button>
                      {!role.is_system && (
                        <button type="button" disabled={busy} onClick={() => remove(role)} className="text-red-700 hover:underline disabled:opacity-50">ลบ</button>
                      )}
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((group) => (
              <GroupRows key={group.name} group={group} roles={roles} current={current} toggle={toggle} busy={busy} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
        <p className="text-sm text-slate-600">
          {dirty.length ? `ยังไม่บันทึก: ${dirty.map((role) => role.name).join(", ")}` : "Admin ได้ทุกสิทธิ์เสมอ · ช่องที่เป็นสีเทาแก้ไม่ได้"}
        </p>
        <div className="flex gap-2">
          <button type="button" disabled={busy || !dirty.length} onClick={() => { setDraft({}); setMessage(""); }} className={buttonClass}>ยกเลิกที่ติ๊ก</button>
          <button type="button" disabled={busy || !dirty.length} onClick={saveAll} className={primaryClass}>{busy ? "กำลังบันทึก..." : "บันทึกสิทธิ์"}</button>
        </div>
      </div>
    </section>
  );
}

function GroupRows({ group, roles, current, toggle, busy }) {
  return (
    <>
      <tr className="border-t border-slate-200 bg-slate-100/70">
        <th scope="rowgroup" className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">{group.name}</th>
        {roles.map((role) => {
          const editable = group.keys.filter((key) => !lockedCell(role, key));
          const all = editable.length > 0 && editable.every((key) => current(role).includes(key));
          return (
            <td key={role.id} className="px-3 py-2 text-center">
              {editable.length > 0 && (
                <label className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <input type="checkbox" checked={all} disabled={busy} onChange={(e) => toggle(role, editable, e.target.checked)}
                    aria-label={`${role.name}: ทั้งกลุ่ม ${group.name}`} />
                  ทั้งกลุ่ม
                </label>
              )}
            </td>
          );
        })}
      </tr>
      {group.keys.map((key) => (
        <tr key={key} className="border-t border-slate-100 hover:bg-blue-50/40">
          <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-normal text-slate-800">
            {PERMISSIONS[key].label}
          </th>
          {roles.map((role) => {
            const locked = lockedCell(role, key);
            const checked = isAdmin(role) || current(role).includes(key);
            return (
              <td key={role.id} className={`px-3 py-2 text-center ${locked ? "bg-slate-50" : ""}`}>
                <input type="checkbox" className="h-4 w-4" checked={checked} disabled={locked || busy}
                  onChange={(e) => toggle(role, [key], e.target.checked)}
                  aria-label={`${role.name}: ${PERMISSIONS[key].label}`} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
