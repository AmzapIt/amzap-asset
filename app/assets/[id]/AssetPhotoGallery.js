"use client";

import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ImageOff, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

// รูปใหญ่หน้า detail: รูปหลักขึ้นก่อน เลื่อนดูได้ด้วยลูกศร ปุ่มคีย์บอร์ด หรือปัดบนมือถือ
export default function AssetPhotoGallery({ assetId, assetCode, photos, canWrite }) {
  const router = useRouter();
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [retries, setRetries] = useState({});
  const [failed, setFailed] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!photos.length) {
    return (
      <div className="mb-6 flex h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
        <ImageOff size={28} aria-hidden="true" />
        <span>ยังไม่มีรูป</span>
        {canWrite && <Link href={`/assets/${assetId}/edit`} className="font-medium text-blue-700 hover:underline">เพิ่มรูปที่หน้าแก้ไข</Link>}
      </div>
    );
  }

  const many = photos.length > 1;
  const current = photos[index];

  function go(next) {
    const target = Math.max(0, Math.min(photos.length - 1, next));
    const box = track.current;
    if (box) box.scrollTo({ left: target * box.clientWidth, behavior: "smooth" });
    setIndex(target);
  }

  function onScroll() {
    const box = track.current;
    if (!box?.clientWidth) return;
    const next = Math.round(box.scrollLeft / box.clientWidth);
    if (next !== index) setIndex(next);
  }

  function retry(photoId) {
    setFailed((previous) => ({ ...previous, [photoId]: false }));
    setRetries((previous) => ({ ...previous, [photoId]: (previous[photoId] ?? 0) + 1 }));
  }

  async function makePrimary() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/assets/${assetId}/photo-links/${current.id}`, { method: "PATCH" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "ตั้งรูปหลักไม่สำเร็จ");
      router.refresh();
    } catch (e) {
      setError(e.message || "ตั้งรูปหลักไม่สำเร็จ");
      setSaving(false);
    }
  }

  return (
    <div className="mb-6">
      <div className="relative">
        <div
          ref={track}
          onScroll={onScroll}
          tabIndex={many ? 0 : undefined}
          role={many ? "region" : undefined}
          aria-roledescription={many ? "carousel" : undefined}
          aria-label={`รูป ${assetCode}`}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
            if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
          }}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-xl bg-slate-100 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, position) => {
            const retryCount = retries[photo.id] ?? 0;
            const src = `/api/assets/${assetId}/photo-preview/${photo.id}?size=large${retryCount ? `&retry=${retryCount}` : ""}`;
            return (
              <div key={photo.id} className="flex h-[min(65vh,520px)] w-full shrink-0 snap-center items-center justify-center"
                aria-label={`รูปที่ ${position + 1} จาก ${photos.length}`} role={many ? "group" : undefined}>
                {failed[photo.id] ? (
                  <button type="button" onClick={() => retry(photo.id)}
                    className="flex flex-col items-center gap-2 text-sm text-blue-700 hover:underline">
                    <ImageOff size={28} aria-hidden="true" />
                    โหลดรูปไม่สำเร็จ · ลองใหม่
                  </button>
                ) : (
                  <a href={photo.url} target="_blank" rel="noopener noreferrer" className="flex h-full w-full items-center justify-center"
                    title="เปิดไฟล์ต้นฉบับในแท็บใหม่">
                    <Image src={src} alt={`รูปที่ ${position + 1} ของ ${assetCode}`} width={1600} height={1200} unoptimized
                      loading={position === 0 ? "eager" : "lazy"}
                      className="max-h-full w-auto max-w-full object-contain"
                      onError={() => setFailed((previous) => ({ ...previous, [photo.id]: true }))} />
                  </a>
                )}
              </div>
            );
          })}
        </div>
        {many && <>
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="รูปก่อนหน้า"
            className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow hover:bg-white disabled:opacity-30">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => go(index + 1)} disabled={index === photos.length - 1} aria-label="รูปถัดไป"
            className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow hover:bg-white disabled:opacity-30">
            <ChevronRight size={22} aria-hidden="true" />
          </button>
          <span className="absolute bottom-2 right-2 rounded-full bg-slate-900/70 px-3 py-1 text-xs font-medium text-white" aria-live="polite">
            {index + 1} / {photos.length}
          </span>
        </>}
        {current.isPrimary && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
            <Star size={12} aria-hidden="true" /> รูปหลัก
          </span>
        )}
      </div>

      {many && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, position) => (
            <button key={photo.id} type="button" onClick={() => go(position)} aria-label={`ไปที่รูปที่ ${position + 1}`}
              aria-current={position === index ? "true" : undefined}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-50 ${position === index ? "border-blue-600" : "border-transparent opacity-70 hover:opacity-100"}`}>
              <Image src={`/api/assets/${assetId}/photo-preview/${photo.id}`} alt="" width={64} height={64} unoptimized loading="lazy"
                className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {canWrite && many && !current.isPrimary && (
        <button type="button" onClick={makePrimary} disabled={saving}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-50">
          <Star size={14} aria-hidden="true" /> {saving ? "กำลังบันทึก…" : "ตั้งรูปนี้เป็นรูปหลัก"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
