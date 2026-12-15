import { redirect } from "next/navigation";

// หน้าเตรียมอุปกรณ์พนักงานเดิมรวมเข้ากับ "จ่ายของ" (/issue): เพิ่มพนักงานใหม่และ Accessories ได้ในที่เดียว
export default function PrepareEmployeePage() {
  redirect("/issue");
}
