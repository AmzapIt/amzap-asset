import Link from "next/link";

// แท็บของหน้า Settings · ทุกแท็บอยู่ในหน้า /settings · Admin เห็นทุกแท็บ คนอื่นเห็นภาพรวมกับ Master Data
// เปลี่ยนรหัสผ่านเป็นเรื่องส่วนตัว อยู่ที่เมนูผู้ใช้ด้านล่าง Sidebar
export const SETTINGS_TABS = [
  ["overview", "ภาพรวมระบบ"],
  ["documents", "เอกสาร"],
  ["labels", "สติ๊กเกอร์"],
  ["photos", "รูป Asset"],
  ["machine", "สคริปต์ตรวจเครื่อง"],
  ["master", "Master Data"],
  ["accounts", "บัญชีผู้ใช้"],
  ["log", "Log การใช้งาน"],
];

export const settingsTabsFor = (admin) => (admin ? SETTINGS_TABS : SETTINGS_TABS.filter(([key]) => ["overview", "master"].includes(key)));

export default function SettingsNav({ view, admin = false }) {
  const tabs = settingsTabsFor(admin);
  return (
    <nav aria-label="เมนูการตั้งค่า" className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:flex sm:flex-wrap">
      {tabs.map(([key, label]) => <Link key={key} href={key === "overview" ? "/settings" : `/settings?tab=${key}`} aria-current={view === key ? "page" : undefined} className={`rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition ${view === key ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</Link>)}
    </nav>
  );
}
