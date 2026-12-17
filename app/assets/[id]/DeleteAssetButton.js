"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// ปุ่มลบ Asset (แสดงเฉพาะ Admin) — ถ้ามีคนถืออยู่ แสดงเหตุผลที่ลบไม่ได้แทนปุ่ม
// API ตรวจสิทธิ์และเงื่อนไขซ้ำอีกครั้งตอนลบ
export default function DeleteAssetButton({ assetId, assetCode, blockers = [] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmCode, setConfirmCode] = useState("");
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  if (blockers.length) {
    return (
      <p className="text-xs text-slate-500">
        ลบไม่ได้: {blockers.map((b) => b.label).join(", ")}
      </p>
    );
  }

  const ready = confirmCode.trim() === assetCode && reason.trim() !== "";

  function close() {
    if (deleting) return;
    setOpen(false);
    setConfirmCode("");
    setReason("");
    setError("");
  }

  async function handleDelete(event) {
    event.preventDefault();
    if (!ready || deleting) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/assets/${assetId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmCode: confirmCode.trim(), reason: reason.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        const reasons = (data.blockers || []).map((b) => b.label).join(", ");
        throw new Error([data.error || "ไม่สามารถลบ Asset ได้", reasons].filter(Boolean).join(" — "));
      }
      router.push("/assets");
      router.refresh();
    } catch (err) {
      setError(err.message || "ไม่สามารถลบ Asset ได้");
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
      >
        🗑 ลบ Asset
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={close}>
          <form
            onSubmit={handleDelete}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 text-left shadow-xl"
          >
            <h2 className="text-lg font-semibold text-slate-900">ลบ {assetCode} ออกจากระบบ</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>ข้อมูลเครื่องและประวัติจ่าย/คืน ย้ายที่ แก้ไข ซ่อม รูป จะถูกลบจากหน้าจอ</li>
              <li>ระบบเก็บสำเนาทั้งหมดไว้ในรายการ &quot;Asset ที่ถูกลบ&quot; และบันทึก Log</li>
              <li>รหัสนี้จะไม่ถูกนำกลับมาใช้ใหม่ · ถ้าเครื่องเลิกใช้ ควรเปลี่ยน Status เป็น Disposed แทน</li>
            </ul>

            <label className="mt-4 block text-sm font-medium text-slate-700">
              เหตุผลที่ลบ <span className="text-red-600">*</span>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="เช่น กรอกซ้ำกับ AMZAP26-PC-002"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>

            <label className="mt-3 block text-sm font-medium text-slate-700">
              พิมพ์ <span className="font-mono text-red-700">{assetCode}</span> เพื่อยืนยัน
              <input
                value={confirmCode}
                onChange={(event) => setConfirmCode(event.target.value)}
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm font-normal"
              />
            </label>

            {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={close} disabled={deleting}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">
                ยกเลิก
              </button>
              <button type="submit" disabled={!ready || deleting}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40">
                {deleting ? "กำลังลบ..." : "ลบถาวร"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
