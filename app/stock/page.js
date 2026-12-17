import Link from "next/link";
import { query } from "@/lib/db";
import { workflowPageAccount } from "@/lib/asset-workflow-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const brandModel = (brand, model) => (brand && model && model.toLocaleLowerCase().startsWith(brand.toLocaleLowerCase()) ? model : [brand, model].filter(Boolean).join(" "));

// คลัง: ของที่อยู่ในแต่ละคลัง (In Stock = พร้อมจ่าย · Repair = รอซ่อม)
// เพิ่ม/ปิดคลังได้ที่ ตั้งค่าระบบ › Master Data › สถานที่ (ช่อง "เป็นคลัง")
export default async function StockPage({ searchParams }) {
  const account = await workflowPageAccount("asset.view");
  const canReceive = account.can("asset.receive");
  const canIssue = account.can("asset.issue");
  const [stocks, assets] = await Promise.all([
    query("SELECT id::text, public.location_label(id) AS name FROM public.locations WHERE is_stock AND is_active ORDER BY id"),
    query(`SELECT a.id::text, a.asset_code, a.asset_name, a.brand, a.model, a.serial_number, a.status,
             a.location_id::text AS stock_id, t.name AS type, c.name AS category
           FROM public.assets a
           JOIN public.locations l ON l.id=a.location_id AND l.is_stock
           LEFT JOIN public.asset_types t ON t.id=a.asset_type_id
           LEFT JOIN public.asset_categories c ON c.id=t.category_id
           WHERE a.status IN ('In Stock','Repair')
             AND NOT EXISTS (SELECT 1 FROM public.asset_assignments x WHERE x.asset_id=a.id AND x.returned_date IS NULL)
           ORDER BY c.id, t.name, a.asset_code`),
  ]);

  const params = await searchParams;
  const current = stocks.rows.find((stock) => stock.id === params?.stock) ?? null;
  const count = (stockId, status) => assets.rows.filter((asset) => (!stockId || asset.stock_id === stockId) && (!status || asset.status === status)).length;
  const rows = assets.rows.filter((asset) => !current || asset.stock_id === current.id);
  const groups = new Map();
  for (const asset of rows) {
    const key = [asset.category, asset.type].filter(Boolean).join(" · ") || "ไม่ระบุประเภท";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(asset);
  }
  const stockName = new Map(stocks.rows.map((stock) => [stock.id, stock.name]));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">คลัง</h1>
            <p className="mt-2 text-slate-500">ของที่อยู่ในคลัง · พร้อมจ่าย {count(null, "In Stock")} ชิ้น · รอซ่อม {count(null, "Repair")} ชิ้น</p>
          </div>
          {(canReceive || canIssue) && (
            <div className="flex flex-wrap gap-2">
              {canReceive && <Link href="/receive" className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-50">📥 รับของเข้า</Link>}
              {canIssue && <Link href="/issue" className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white hover:bg-blue-900">📤 จ่ายของ</Link>}
            </div>
          )}
        </header>

        <nav aria-label="เลือกคลัง" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[{ id: "", name: "ทุกคลัง" }, ...stocks.rows].map((stock) => {
            const active = (current?.id ?? "") === stock.id;
            return (
              <Link key={stock.id || "all"} href={stock.id ? `/stock?stock=${stock.id}` : "/stock"} aria-current={active ? "page" : undefined}
                className={`rounded-2xl border bg-white p-4 shadow-sm transition hover:border-blue-400 ${active ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}>
                <p className="font-semibold">{stock.name}</p>
                <p className="mt-1 text-2xl font-bold">{count(stock.id || null)}</p>
                <p className="text-sm text-slate-500">พร้อมจ่าย {count(stock.id || null, "In Stock")} · รอซ่อม {count(stock.id || null, "Repair")}</p>
              </Link>
            );
          })}
        </nav>

        {!rows.length && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-slate-500">ไม่มีของใน{current ? current.name : "คลัง"}</p>}
        {[...groups].map(([group, items]) => (
          <section key={group} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2 font-semibold">{group} <span className="font-normal text-slate-500">({items.length})</span></h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr><th className="px-4 py-2 font-medium">รหัส</th><th className="px-4 py-2 font-medium">ยี่ห้อ / รุ่น</th><th className="px-4 py-2 font-medium">Serial</th>{!current && <th className="px-4 py-2 font-medium">คลัง</th>}<th className="px-4 py-2 font-medium">สถานะ</th>{canIssue && <th className="px-4 py-2" />}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((asset) => (
                    <tr key={asset.id}>
                      <td className="px-4 py-2 font-mono"><Link href={`/assets/${asset.id}`} className="text-blue-700 hover:underline">{asset.asset_code}</Link></td>
                      <td className="px-4 py-2">{brandModel(asset.brand, asset.model) || asset.asset_name || "-"}</td>
                      <td className="px-4 py-2 text-slate-600">{asset.serial_number || "-"}</td>
                      {!current && <td className="px-4 py-2">{stockName.get(asset.stock_id)}</td>}
                      <td className="px-4 py-2">{asset.status === "Repair" ? <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-800">รอซ่อม</span> : <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-800">พร้อมจ่าย</span>}</td>
                      {canIssue && <td className="px-4 py-2 text-right">{asset.status === "In Stock" && <Link href={`/issue?assetIds=${asset.id}`} className="text-blue-700 hover:underline">จ่าย</Link>}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
