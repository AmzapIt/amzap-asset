// เลขที่เอกสาร: <ประเภท>-<ปี ค.ศ.>-<ลำดับ 4 หลัก> เริ่มลำดับใหม่ทุกปี (เวลาไทย)
// ไฟล์นี้ไม่ import DB เพื่อให้หน้าจอและ test ใช้ฟังก์ชันจัดรูปแบบได้
import { bangkokDate } from "./issue-dates.js";

export const DOCUMENT_TYPES = {
  REQ: "ใบขอเบิก / เปลี่ยนทดแทน",
  HO: "ใบรับมอบ",
  RT: "ใบคืนทรัพย์สิน",
};

export function formatDocumentNumber(prefix, year, sequence) {
  if (!Object.hasOwn(DOCUMENT_TYPES, prefix)) throw new Error(`Unknown document type: ${prefix}`);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new Error("Invalid document year");
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error("Invalid document sequence");
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export function documentYear(now = new Date()) {
  return Number(bangkokDate(now).slice(0, 4));
}

// ใบขอเบิกเก่าที่สร้างก่อนมีเลขที่ (กรณียังไม่ได้รัน migration 038) ใช้รูปแบบเดิม
export function requisitionNumber(request) {
  return request?.document_no || `REQ-${String(request?.id ?? "").padStart(6, "0")}`;
}

// จองเลขถัดไปใน transaction ของผู้เรียก · row lock ของ counter กันเลขซ้ำเมื่อออกพร้อมกัน
// ถ้า transaction ถูก rollback เลขจะไม่ถูกใช้และไม่ข้าม
export async function nextDocumentNumber(client, prefix, now = new Date()) {
  const year = documentYear(now);
  formatDocumentNumber(prefix, year, 1);
  const row = (await client.query(`INSERT INTO public.document_counters (prefix,year,last_no) VALUES ($1,$2,1)
    ON CONFLICT (prefix,year) DO UPDATE SET last_no=public.document_counters.last_no+1, updated_at=now()
    RETURNING last_no`, [prefix, year])).rows[0];
  return formatDocumentNumber(prefix, year, Number(row.last_no));
}

function logParams(entry) {
  return [
    entry.userId ?? null,
    entry.userName ?? null,
    (entry.assets ?? []).map((asset) => asset.id),
    (entry.assets ?? []).map((asset) => asset.asset_code ?? ""),
    JSON.stringify(entry.details ?? {}),
    entry.accountId ?? null,
  ];
}

// เปิดใบเดิมซ้ำภายในช่วงนี้ (รีโหลด, PDF viewer เรียกซ้ำ, กดสองครั้ง) ได้เลขเดิม ไม่ออกเลขใหม่
export const REPRINT_WINDOW_MINUTES = 10;

// ออกเลขที่ บันทึก log และสร้างไฟล์ใน transaction เดียว
// render(documentNo) ล้มเหลว → rollback ไม่มีเลขที่หรือ log ค้าง
// ผู้ออก พนักงาน รายการ Asset และรายละเอียดเหมือนใบล่าสุดภายใน 10 นาที → ใช้เลขเดิม
export async function issueNumberedDocument(pool, prefix, entry, render) {
  if (!["HO", "RT"].includes(prefix)) throw new Error(`Not a logged document type: ${prefix}`);
  const params = logParams(entry);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('issued-documents',0))");
    const recent = (await client.query(`SELECT document_no FROM public.issued_documents
      WHERE doc_type=$1 AND user_id IS NOT DISTINCT FROM $2 AND asset_ids=$3::bigint[] AND details=$4::jsonb
        AND issued_by_account_id IS NOT DISTINCT FROM $5 AND issued_at > now() - make_interval(mins => $6)
      ORDER BY id DESC LIMIT 1`, [prefix, params[0], params[2], params[4], params[5], REPRINT_WINDOW_MINUTES])).rows[0];
    let documentNo = recent?.document_no;
    if (!documentNo) {
      documentNo = await nextDocumentNumber(client, prefix);
      await client.query(`INSERT INTO public.issued_documents
        (doc_type,document_no,user_id,user_name,asset_ids,asset_codes,details,issued_by_account_id)
        VALUES ($1,$2,$3,$4,$5::bigint[],$6::text[],$7::jsonb,$8)`, [prefix, documentNo, ...params]);
    }
    const result = await render(documentNo);
    await client.query("COMMIT");
    return { documentNo, result, reused: Boolean(recent) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
