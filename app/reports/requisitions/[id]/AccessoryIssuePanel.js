"use client";

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { readApiResponse } from '@/lib/client-api';

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5';
const stockLabel = (s) => [s.brand, s.model, s.serial_number && `S/N ${s.serial_number}`].filter(Boolean).join(' ') || 'ไม่ระบุยี่ห้อ/รุ่น';
const thaiDate = (value) => value ? value.split('-').reverse().join('/') : '';

// จ่าย Accessory ตามรายการในใบขอเบิก ทีละรายการ (ตัดสต็อกจริง)
export default function AccessoryIssuePanel({ requisitionId, lines, issues, stock, canWrite, today }) {
  const issuedByKey = new Map(issues.map((issue) => [issue.item_key, issue]));
  const pending = lines.filter((line) => !issuedByKey.has(line.key)).length;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-bold">จ่าย Accessory ตามใบนี้</h2>
        <p className="mt-1 text-sm text-slate-600">
          {pending ? `ยังไม่จ่าย ${pending} จาก ${lines.length} รายการ · กดจ่ายแล้วระบบตัดสต็อกและบันทึกว่าพนักงานถือของทันที` : 'จ่ายครบทุกรายการแล้ว'}
        </p>
      </div>
      <ul className="space-y-3">
        {lines.map((line) => <IssueLine key={line.key} requisitionId={requisitionId} line={line}
          issue={issuedByKey.get(line.key)} stock={stock.filter((s) => s.accessory_type_id === String(line.accessoryTypeId))}
          canWrite={canWrite} today={today} />)}
      </ul>
    </section>
  );
}

function IssueLine({ requisitionId, line, issue, stock, canWrite, today }) {
  const router = useRouter();
  const [stockId, setStockId] = useState('');
  const [date, setDate] = useState(today);
  const [returnedAction, setReturnedAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(null);
  const replacement = Boolean(line.returnedAccessoryId);
  const enough = stock.filter((s) => s.available_quantity >= line.quantity);
  const title = `${line.index + 1}. ${line.name} × ${line.quantity}`;

  if (issue) {
    return (
      <li className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
        <p className="font-semibold">{title} <span className="ml-1 text-emerald-800">✓ จ่ายแล้ว</span></p>
        <p className="mt-1 text-slate-700">
          {stockLabel(issue)} · วันที่ {thaiDate(issue.issued_date)} · โดย {issue.issued_by_name}
          {issue.returned_action && ` · ของเดิม${issue.returned_action === 'return' ? 'คืนเข้าคลัง' : 'ตัดออก (ชำรุด)'}`}
        </p>
      </li>
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const body = { item_key: line.key, stock_item_id: stockId, issued_date: date,
      ...(replacement ? { returned_action: returnedAction } : {}) };
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature) attempt.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      await readApiResponse(await fetch(`/api/asset-requisitions/${requisitionId}/issue`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, request_id: attempt.current.id }),
      }));
      router.refresh();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4 text-sm">
      <p className="font-semibold">{title}</p>
      {replacement && <p className="mt-1 text-slate-600">เปลี่ยนทดแทน: {line.returnedAccessoryLabel || line.name}</p>}
      {line.details && <p className="mt-1 text-slate-600">รายละเอียด: {line.details}</p>}
      {!canWrite ? <p className="mt-2 text-slate-500">ยังไม่จ่าย</p> : !enough.length ? (
        <p className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-900">
          ในคลังไม่มี {line.name} พอ {line.quantity} ชิ้น · รับของเข้าคลังที่หน้า Accessories ก่อน แล้วกลับมาจ่าย
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 grid gap-3 md:grid-cols-3">
          <fieldset disabled={busy} className="contents">
            <label className="font-medium md:col-span-2">ของที่จ่าย *
              <select required value={stockId} onChange={(e) => setStockId(e.target.value)} className={inputClass}>
                <option value="">เลือกจากคลัง</option>
                {enough.map((s) => <option key={s.id} value={s.id}>{stockLabel(s)} · คงเหลือ {s.available_quantity}</option>)}
              </select>
            </label>
            <label className="font-medium">วันที่จ่าย *
              <input type="date" required value={date} max={replacement ? today : undefined} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </label>
            {replacement && <div className="md:col-span-3" role="radiogroup" aria-label="ของเดิม">
              <p className="font-medium">ของเดิมที่คืน *</p>
              <div className="mt-1 flex flex-wrap gap-4">
                {[['return', 'คืนเข้าคลัง (ยังใช้ได้)'], ['dispose', 'ตัดออก (ชำรุด)']].map(([value, label]) => (
                  <label key={value} className="inline-flex min-h-11 items-center gap-2">
                    <input type="radio" name={`returned-${line.key}`} required checked={returnedAction === value} onChange={() => setReturnedAction(value)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>}
            <div className="md:col-span-3">
              <button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 font-semibold text-white disabled:opacity-50">
                {busy ? 'กำลังบันทึก…' : `จ่าย ${line.quantity} ชิ้น`}
              </button>
            </div>
          </fieldset>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700 md:col-span-3">{error}</p>}
        </form>
      )}
    </li>
  );
}
