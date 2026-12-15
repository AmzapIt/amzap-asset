import { redirect } from "next/navigation";

// หน้าเพิ่ม Asset เดิมย้ายไปเป็น "รับของเข้า" (/receive) แบบ 3 ขั้น
export default function AddAssetPage() {
  redirect("/receive");
}
