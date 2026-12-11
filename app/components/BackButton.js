"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NAV_STACK_EVENT, NAV_STACK_KEY, backTarget, parseNavStack } from "@/lib/back-navigation";

function subscribe(callback) {
  window.addEventListener(NAV_STACK_EVENT, callback);
  return () => window.removeEventListener(NAV_STACK_EVENT, callback);
}

function readRaw() {
  try {
    return window.sessionStorage.getItem(NAV_STACK_KEY) || "";
  } catch {
    return "";
  }
}

// ปุ่ม "← กลับ · ชื่อหน้า" กลับไปหน้าที่จากมาจริง
// ถ้าเปิดหน้านี้ตรงจากลิงก์ (ไม่รู้ว่ามาจากไหน) ไปที่ fallbackHref
export default function BackButton({ fallbackHref, fallbackLabel, className = "" }) {
  const pathname = usePathname();
  const router = useRouter();
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const target = useMemo(() => backTarget(parseNavStack(raw), pathname), [raw, pathname]);
  const href = target?.href || fallbackHref;
  const label = target?.label || fallbackLabel;

  function handleClick(event) {
    // ย้อนประวัติเบราว์เซอร์เพื่อได้ตำแหน่งเลื่อนเดิมคืน (ยกเว้นกดค้าง Ctrl/กลางเมาส์เปิดแท็บใหม่)
    if (!target?.useHistory || window.history.length < 2) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.back();
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-100 ${className}`}
    >
      <span aria-hidden="true">←</span>
      <span>กลับ</span>
      {label && <span className="min-w-0 truncate font-normal text-slate-500">· {label}</span>}
    </Link>
  );
}
