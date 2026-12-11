"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { NAV_STACK_EVENT, NAV_STACK_KEY, nextNavStack, pageLabel, parseNavStack } from "@/lib/back-navigation";

function readStack() {
  try {
    return parseNavStack(window.sessionStorage.getItem(NAV_STACK_KEY));
  } catch {
    return [];
  }
}

function writeStack(stack) {
  try {
    window.sessionStorage.setItem(NAV_STACK_KEY, JSON.stringify(stack));
  } catch {
    // ไม่จำเส้นทางได้ ปุ่มกลับจะใช้หน้าเริ่มต้นแทน
  }
  window.dispatchEvent(new Event(NAV_STACK_EVENT));
}

// อัปเดตชื่อหน้าและ query ของหน้าปัจจุบันจาก DOM ที่แสดงอยู่
function refreshCurrent() {
  const stack = readStack();
  const top = stack.at(-1);
  if (!top || top.path !== window.location.pathname) return;
  // หน้าไหนอยากตั้งชื่อเองใส่ data-back-label ไว้ ไม่งั้นใช้หัวข้อ h1
  const named = document.querySelector("[data-back-label]")?.getAttribute("data-back-label");
  const label = pageLabel(named || document.querySelector("main h1, h1")?.textContent, top.path);
  const search = window.location.search;
  if (label === top.label && search === top.search) return;
  writeStack([...stack.slice(0, -1), { ...top, label, search }]);
}

// จดเส้นทางที่เปิดในแท็บนี้ ให้ปุ่ม "← กลับ" แสดงชื่อหน้าที่จากมาได้ถูกต้อง
export default function NavigationTracker() {
  const pathname = usePathname();
  const popped = useRef(false);

  useEffect(() => {
    const onPop = () => { popped.current = true; };
    // ก่อนออกจากหน้า (คลิกลิงก์/ปุ่ม) จดชื่อหน้าจากหัวข้อที่แสดงอยู่ตอนนั้น
    const onClick = () => refreshCurrent();
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  useEffect(() => {
    writeStack(nextNavStack(readStack(), { path: pathname, search: window.location.search }, { popped: popped.current }));
    popped.current = false;
    const frame = window.requestAnimationFrame(refreshCurrent);
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
