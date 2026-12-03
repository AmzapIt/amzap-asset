// บันทึก Log จาก API route ที่ไม่ได้ส่ง account มา: อ่านผู้ทำรายการจาก session
import { auth } from "@/auth";
import { logActivity } from "./activity-log.js";

export async function logAction(entry) {
  let accountId = entry.accountId;
  if (accountId === undefined) {
    try { accountId = (await auth())?.user?.id ?? null; } catch { accountId = null; }
  }
  return logActivity({ ...entry, accountId });
}
