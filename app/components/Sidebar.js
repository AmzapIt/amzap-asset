"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileText,
  Handshake,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  Package,
  Printer,
  Settings,
  Undo2,
  Warehouse,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";

// เมนูแบ่งกลุ่มตามงาน · แต่ละหน้าเข้าได้ทางเดียว
// Hiding links improves navigation, but it is not a security boundary.
// Every page and mutation verifies the current role on the server.
function menuGroups(role) {
  const operational = ["Admin", "IT Staff"].includes(role);
  const only = (allowed, items) => (allowed ? items : []);
  // แยกกลุ่มตามงาน แสดงทุกเมนู · งานหลัก (รับ–จ่าย–คืน) อยู่บนสุด
  return [
    {
      title: "งานหลัก",
      items: [
        { href: "/", label: "Dashboard", icon: LayoutDashboard },
        ...only(operational, [
          { href: "/receive", label: "รับของเข้า", icon: PackagePlus, also: ["/assets/add"] },
          { href: "/issue", label: "จ่ายของ", icon: PackageMinus },
          { href: "/return", label: "รับคืน", icon: PackageCheck },
        ]),
      ],
    },
    {
      title: "ทรัพย์สิน",
      items: [
        { href: "/assets", label: "รายการ Asset", icon: Package },
        { href: "/stock", label: "คลัง", icon: Warehouse },
        // Consumables เป็นแท็บในหน้า Accessories (/consumables พาไปแท็บนั้น)
        { href: "/accessories", label: "Accessories / Consumables", icon: Boxes, also: ["/consumables"] },
        { href: "/licenses", label: "License", icon: KeyRound },
      ],
    },
    {
      title: "พนักงาน",
      items: [
        { href: "/users", label: "รายชื่อพนักงาน", icon: Users },
        ...only(operational, [{ href: "/reports/offboarding", label: "ลาออก / คืนของค้าง", icon: UserMinus }]),
      ],
    },
    {
      title: "เอกสาร",
      items: [
        { href: "/reports/handover", label: "ใบรับมอบ", icon: Handshake },
        ...only(operational, [{ href: "/reports/return-forms", label: "ใบคืนทรัพย์สิน", icon: Undo2 }]),
        { href: "/reports/verifications", label: "ใบตรวจยืนยัน", icon: BadgeCheck },
        { href: "/reports/requisitions", label: "ใบขอเบิก (เก่า)", icon: FileText },
      ],
    },
    {
      title: "ตรวจสอบ",
      items: [
        ...only(operational, [{ href: "/labels", label: "ติดสติ๊กเกอร์", icon: Printer }]),
        { href: "/asset-counts", label: "ตรวจนับ Asset", icon: ClipboardCheck },
        ...only(operational, [{ href: "/it-follow-up", label: "งาน IT ต้องติดตาม", icon: ClipboardList }]),
      ],
    },
    {
      title: "รายงาน",
      items: [
        { href: "/reports/assets", label: "Export Asset", icon: Download },
        ...only(operational, [{ href: "/reports/custody", label: "ประวัติเบิก–คืน", icon: History }]),
      ],
    },
    {
      title: "ระบบ",
      items: [
        { href: "/settings", label: "ตั้งค่าระบบ", icon: Settings, also: ["/master", "/accounts"] },
      ],
    },
  ];
}

export default function Sidebar({ user }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const pathname = usePathname();

  // Drawer มือถือล็อกการเลื่อนหน้าด้านหลังและรองรับปุ่ม Escape
  useEffect(() => {
    if (!isMobileOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsMobileOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMobileOpen]);

  // ถ้ายังไม่ได้ Login เช่นหน้า /login ไม่ต้องแสดง Sidebar
  if (!user) return null;

  const groups = menuGroups(user.role);

  function isActive(item) {
    const prefixes = [item.href, ...(item.also ?? [])];
    return item.href === "/" ? pathname === "/" : prefixes.some((href) => pathname === href || pathname.startsWith(`${href}/`));
  }

  function renderNav(onNavigate, mobile = false) {
    return (
      <nav className="flex flex-col gap-4" aria-label="เมนูหลัก">
        {groups.filter((group) => group.items.length).map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{group.title}</p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition ${mobile ? "min-h-11 py-2" : "py-2"} ${
                        active ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                      }`}
                    >
                      <item.icon size={17} aria-hidden="true" className="shrink-0" />
                      <span className="min-w-0">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  function renderUserMenu(onNavigate, mobile = false) {
    const itemClass = `flex w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 ${mobile ? "min-h-11 py-2" : "py-2"}`;
    return (
      <div className="border-t border-slate-200 pt-4">
        <div className="px-3 pb-2">
          <p className="truncate text-sm font-semibold text-slate-800">{user.name || user.email}</p>
          <p className="text-xs text-slate-500">{user.role}</p>
        </div>
        <Link href="/account/password" onClick={onNavigate}
          className={`${itemClass} ${pathname === "/account/password" ? "bg-blue-50 text-blue-700" : ""}`}>
          <Lock size={17} aria-hidden="true" /> เปลี่ยนรหัสผ่าน
        </Link>
        <form action={logoutAction}>
          <button type="submit" className={itemClass}>
            <LogOut size={17} aria-hidden="true" /> ออกจากระบบ
          </button>
        </form>
      </div>
    );
  }

  return (
    <>
      {/* มือถือใช้ Top bar + Drawer เพื่อไม่ให้ Sidebar บีบพื้นที่เนื้อหา */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 shadow-sm backdrop-blur lg:hidden">
        <Link href="/" className="font-bold text-slate-900">
          AMZAP Asset
        </Link>
        <button
          type="button"
          onClick={() => setIsMobileOpen(true)}
          aria-label="เปิดเมนู"
          aria-controls="mobile-navigation"
          aria-expanded={isMobileOpen}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50"
        >
          <Menu size={22} />
        </button>
      </header>

      {isMobileOpen && (
        <>
          <button
            type="button"
            aria-label="ปิดเมนู"
            onClick={() => setIsMobileOpen(false)}
            className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px] lg:hidden"
          />

          <aside
            id="mobile-navigation"
            aria-label="เมนูหลักบนมือถือ"
            className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100vw-3rem))] flex-col gap-4 overflow-y-auto border-r border-slate-200 bg-white p-4 shadow-2xl lg:hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <p className="font-bold text-slate-900">AMZAP Asset</p>
              <button
                type="button"
                onClick={() => setIsMobileOpen(false)}
                aria-label="ปิดเมนู"
                className="ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700"
              >
                <X size={21} />
              </button>
            </div>
            {renderNav(() => setIsMobileOpen(false), true)}
            {renderUserMenu(() => setIsMobileOpen(false), true)}
          </aside>
        </>
      )}

      <aside
        className={`${
          isCollapsed ? "w-16 px-2" : "w-60 px-3"
        } sticky top-0 hidden h-screen shrink-0 overflow-y-auto border-r border-slate-200 bg-white py-5 shadow-sm transition-all duration-200 lg:block`}
      >
        <div className={`${isCollapsed ? "justify-center" : "justify-end"} flex items-center gap-2 border-b border-slate-200 pb-4`}>
          {!isCollapsed && <p className="mr-auto px-1 text-lg font-bold text-gray-800">AMZAP Asset</p>}
          <button
            type="button"
            onClick={() => setIsCollapsed((collapsed) => !collapsed)}
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            aria-label={isCollapsed ? "แสดงเมนู" : "ซ่อนเมนู"}
            title={isCollapsed ? "แสดงเมนู" : "ซ่อนเมนู"}
          >
            {isCollapsed ? <ChevronRight size={19} /> : <ChevronLeft size={19} />}
          </button>
        </div>

        {!isCollapsed ? (
          <div className="mt-4 flex flex-col gap-5">
            {renderNav()}
            {renderUserMenu()}
          </div>
        ) : (
          <nav className="mt-4 flex flex-col items-center gap-1" aria-label="เมนูหลัก">
            {groups.map((group, index) => (
              <div key={group.title} className={`flex flex-col items-center gap-1 ${index ? "border-t border-slate-100 pt-1" : ""}`}>
                {group.items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive(item) ? "page" : undefined}
                    className={`flex h-10 w-10 items-center justify-center rounded-lg transition ${
                      isActive(item) ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    <item.icon size={18} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        )}
      </aside>
    </>
  );
}
