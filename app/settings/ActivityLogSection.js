import Link from "next/link";
import { getActivityLog, LOG_CATEGORIES, LOG_PAGE_SIZE } from "@/lib/activity-log";
import ClearLogButton from "./ClearLogButton";

// แท็บ "Log การใช้งาน" ในหน้า Settings (Admin เท่านั้น · หน้า Settings ตรวจสิทธิ์ก่อนเรียก)
// 1 รายการ = 1 บรรทัด ข้อความยาวถูกตัดและดูเต็มได้เมื่อชี้เมาส์
const CATEGORY_STYLE = {
  document: "bg-blue-50 text-blue-700 ring-blue-200",
  asset: "bg-slate-100 text-slate-700 ring-slate-200",
  accessory: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  label: "bg-amber-50 text-amber-800 ring-amber-200",
  employee: "bg-violet-50 text-violet-700 ring-violet-200",
  license: "bg-cyan-50 text-cyan-800 ring-cyan-200",
  consumable: "bg-teal-50 text-teal-800 ring-teal-200",
  master: "bg-stone-100 text-stone-700 ring-stone-200",
  account: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  login: "bg-sky-50 text-sky-700 ring-sky-200",
  settings: "bg-orange-50 text-orange-800 ring-orange-200",
  system: "bg-red-50 text-red-700 ring-red-200",
};

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});

const inputClass = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const BASE_HREF = "/settings?tab=log";
const cell = "max-w-0 truncate px-3 py-2";

export default async function ActivityLogSection({ filters }) {
  let log;
  try {
    log = await getActivityLog(filters);
  } catch (error) {
    console.error("Activity log load failed", error);
    const missing = ["42P01", "42703"].includes(error.code);
    return (
      <section className="space-y-3">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
          {missing ? "ฐานข้อมูลยังไม่พร้อม กรุณาให้ IT รัน migrations/039-activity-events.sql ก่อนใช้งาน" : "ไม่สามารถโหลด Log ได้"}
        </p>
        <Link href={BASE_HREF} className="text-blue-700 hover:underline">ลองใหม่</Link>
      </section>
    );
  }

  const base = { cat: filters.category, from: filters.from, to: filters.to, q: filters.search };
  const query = (extra = {}) => new URLSearchParams(Object.entries({ ...base, ...extra }).filter(([, value]) => value));
  const href = (extra = {}) => {
    const params = query(extra);
    return `${BASE_HREF}${params.size ? `&${params}` : ""}`;
  };
  const exportParams = query();
  const exportHref = `/api/activity-log${exportParams.size ? `?${exportParams}` : ""}`;
  const filtered = Boolean(filters.category || filters.from || filters.to || filters.search);

  return (
    <>
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Log การใช้งาน</h2>
            <p className="mt-1 text-sm text-slate-600">ทุกการกระทำในระบบ: เอกสาร, Asset, Accessories, Label, พนักงาน, License, บัญชี, Login และ Settings</p>
          </div>
          <ClearLogButton exportHref={exportHref} />
        </div>
        <form action="/settings" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
          <input type="hidden" name="tab" value="log" />
          <label className="text-sm font-medium text-slate-700">หมวด
            <select name="cat" defaultValue={filters.category} className={inputClass}>
              <option value="">ทั้งหมด</option>
              {Object.entries(LOG_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">ตั้งแต่วันที่
            <input type="date" name="from" defaultValue={filters.from} className={inputClass} />
          </label>
          <label className="text-sm font-medium text-slate-700">ถึงวันที่
            <input type="date" name="to" defaultValue={filters.to} className={inputClass} />
          </label>
          <label className="text-sm font-medium text-slate-700">ค้นหา
            <input type="search" name="q" defaultValue={filters.search} maxLength={100}
              placeholder="เลขที่, Asset Code, ชื่อพนักงาน, ผู้ทำรายการ" className={inputClass} />
          </label>
          <div className="flex gap-2">
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">กรอง</button>
            {filtered && <Link href={BASE_HREF} className="rounded-lg px-3 py-2 text-sm text-blue-700 hover:bg-blue-50">ล้าง</Link>}
          </div>
        </form>
      </section>

      <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        {log.events.length ? (
          <table className="w-full min-w-[960px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-36" /><col className="w-28" /><col className="w-[22%]" /><col className="w-[15%]" />
              <col className="w-[15%]" /><col /><col className="w-32" />
            </colgroup>
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                {["เวลา", "หมวด", "รายการ", "เลขที่/อ้างอิง", "พนักงาน", "รายละเอียด", "โดย"].map((label) =>
                  <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {log.events.map((event) => (
                <tr key={event.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                    <time dateTime={new Date(event.occurred_at).toISOString()}>{timeFormat.format(new Date(event.occurred_at)).replace(",", "")}</time>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${CATEGORY_STYLE[event.category] ?? CATEGORY_STYLE.system}`}>
                      {LOG_CATEGORIES[event.category] ?? event.category}
                    </span>
                  </td>
                  <td className={`${cell} font-medium text-slate-900`} title={event.action}>{event.action}</td>
                  <td className={cell} title={event.ref ?? ""}>
                    {event.ref ? (event.href
                      ? <Link href={event.href} className="font-medium text-blue-700 hover:underline">{event.ref}</Link>
                      : <span className="text-slate-700">{event.ref}</span>) : <span className="text-slate-300">-</span>}
                  </td>
                  <td className={`${cell} text-slate-800`} title={event.employee_name ?? ""}>{event.employee_name || <span className="text-slate-300">-</span>}</td>
                  <td className={`${cell} text-slate-600`} title={event.detail ?? ""}>{event.detail || <span className="text-slate-300">-</span>}</td>
                  <td className={`${cell} text-slate-500`} title={event.actor_name ?? ""}>{event.actor_name || "ไม่ระบุ"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-8 text-center text-slate-500">{filtered ? "ไม่พบรายการตามเงื่อนไข" : "ยังไม่มีรายการ ระบบจะเริ่มบันทึกเมื่อมีการใช้งาน"}</p>
        )}
      </section>

      <nav className="flex items-center justify-between text-sm" aria-label="แบ่งหน้า">
        {filters.cursor ? <Link href={href()} className="text-blue-700 hover:underline">← กลับไปล่าสุด</Link> : <span />}
        <span className="text-slate-500">แสดงครั้งละ {LOG_PAGE_SIZE} รายการ</span>
        {log.nextCursor ? <Link href={href({ cursor: log.nextCursor })} className="text-blue-700 hover:underline">เก่ากว่า →</Link> : <span />}
      </nav>
    </>
  );
}
