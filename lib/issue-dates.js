// กติกาวันที่ของการมอบ/เบิกและการคืน ใช้ร่วมกันทั้ง server และหน้าจอ
// มอบล่วงหน้าได้ (เตรียมเครื่องให้พนักงานใหม่) ส่วนการคืนห้ามวันอนาคต
// ยกเว้นของที่ยังไม่ถึงวันรับมอบ ให้คืนได้ในวันรับมอบนั้น

export const ADVANCE_ISSUE_DAYS = 30;

export function bangkokDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

// วันที่มอบ/เบิกล่าสุดที่ยอมรับ
export function latestIssueDate(today) {
  return addDays(today, ADVANCE_ISSUE_DAYS);
}

// วันที่คืนล่าสุดที่ยอมรับ: วันนี้ หรือวันรับมอบถ้ายังมาไม่ถึง
export function latestReturnDate(today, issuedDate) {
  return issuedDate && issuedDate > today ? issuedDate : today;
}
