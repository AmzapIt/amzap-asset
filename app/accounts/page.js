import { redirect } from "next/navigation";

// บัญชีผู้ใช้ย้ายไป Settings → บัญชีผู้ใช้ · ลิงก์เก่ายังใช้ได้
export default function AccountsRedirect() {
  redirect("/settings?tab=accounts");
}
