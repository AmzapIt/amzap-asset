import Link from "next/link";
import { workflowPageAccount } from "@/lib/asset-workflow-api";

// เมนูแบ่งเป็นกลุ่มตาม Sidebar: เอกสาร / รายงาน / พนักงาน · แต่ละหน้าแสดงเฉพาะแท็บในกลุ่มของตัวเอง
// URL ยังเป็น /reports/... เหมือนเดิม ลิงก์ที่บันทึกไว้ใช้ได้
export const REPORT_GROUPS = {
  documents: {
    eyebrow: "เอกสาร",
    tabs: [
      { href: "/reports/requisitions", view: "requisitions", label: "ใบขอเบิก" },
      { href: "/reports/handover", view: "handover", label: "ใบรับมอบ" },
      { href: "/reports/return-forms", view: "return-forms", label: "ใบคืนทรัพย์สิน", operational: true },
      { href: "/reports/verifications", view: "verifications", label: "ใบตรวจยืนยัน" },
    ],
  },
  reports: {
    eyebrow: "รายงาน",
    tabs: [
      { href: "/reports/assets", view: "assets", label: "Export Asset" },
      { href: "/reports/custody", view: "custody", label: "ผู้ถือครองและประวัติเบิก–คืน", operational: true },
    ],
  },
  employees: {
    eyebrow: "พนักงาน",
    tabs: [
      { href: "/users", view: "users", label: "รายชื่อพนักงาน" },
      { href: "/reports/offboarding", view: "offboarding", label: "ลาออก / คืนของค้าง", operational: true },
    ],
  },
};

export function reportGroupOf(view) {
  return Object.values(REPORT_GROUPS).find((group) => group.tabs.some((tab) => tab.view === view)) ?? REPORT_GROUPS.reports;
}

// Layout กลางของหน้าเอกสาร/รายงาน ขณะที่แต่ละ route โหลดเฉพาะข้อมูลที่ใช้
// หน้าที่ไม่ส่ง canViewOperational มา จะตรวจสิทธิ์จากบัญชีปัจจุบันเอง (Admin/IT Staff เห็นแท็บงาน IT)
export default async function ReportsShell({ children, description, title, view, canViewOperational }) {
  const group = reportGroupOf(view);
  const operational = canViewOperational ?? (await workflowPageAccount()).canWrite;
  const tabs = group.tabs.filter((tab) => operational || !tab.operational);
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-[1600px] space-y-6">
        <header className="rounded-2xl bg-gradient-to-br from-slate-900 to-blue-900 p-5 text-white shadow-lg sm:p-7">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-blue-200">
            {group.eyebrow}
          </p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{title}</h1>
          <p className="mt-2 text-blue-100">{description}</p>
        </header>

        <nav
          aria-label={`เมนู${group.eyebrow}`}
          className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:flex sm:flex-wrap"
        >
          {tabs.map((tab) => {
            const isActive = view === tab.view;

            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition ${
                  isActive
                    ? "bg-blue-700 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {children}
      </div>
    </main>
  );
}

// แสดง error แทนรายการว่าง เพื่อไม่ให้ผู้ใช้เข้าใจผิดว่าไม่มีข้อมูลในระบบ
export function ReportLoadError({ retryHref }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 sm:px-6 sm:py-8">
      <p
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700"
      >
        ไม่สามารถโหลดข้อมูลรายงานได้
      </p>
      <Link
        className="mt-4 inline-block text-blue-700 hover:underline"
        href={retryHref}
      >
        ลองใหม่
      </Link>
    </main>
  );
}
