import Link from "next/link";

// แท็บของหน้า Settings · ทุกแท็บอยู่ในหน้า /settings · แต่ละแท็บแสดงตามสิทธิ์ (ไม่มี perm = ทุกคน)
// เปลี่ยนรหัสผ่านเป็นเรื่องส่วนตัว อยู่ที่เมนูผู้ใช้ด้านล่าง Sidebar
export const SETTINGS_TABS = [
  ["overview", "ภาพรวมระบบ"],
  ["documents", "เอกสาร", "settings.manage"],
  ["photos", "รูป Asset", "settings.manage"],
  ["machine", "สคริปต์ตรวจเครื่อง", "settings.manage"],
  ["master", "Master Data"],
  ["accounts", "บัญชีผู้ใช้", "account.manage"],
  ["roles", "Role และสิทธิ์", "account.manage"],
  ["log", "Log การใช้งาน", "log.view"],
];

// can: ฟังก์ชันตรวจสิทธิ์ของบัญชี (account.can)
export const settingsTabsFor = (can) => SETTINGS_TABS.filter(([, , perm]) => !perm || can(perm));

export default function SettingsNav({ view, tabs }) {
  return (
    <nav aria-label="เมนูการตั้งค่า" className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:flex sm:flex-wrap">
      {tabs.map(([key, label]) => <Link key={key} href={key === "overview" ? "/settings" : `/settings?tab=${key}`} aria-current={view === key ? "page" : undefined} className={`rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition ${view === key ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</Link>)}
    </nav>
  );
}
