import { redirect } from "next/navigation";

// หน้า Master Data ย้ายไปอยู่ใน Settings → Master Data แล้ว · ลิงก์เก่ายังใช้ได้
export default async function MasterRedirect({ params }) {
  const { kind } = await params;
  redirect(`/settings?tab=master&kind=${encodeURIComponent(kind)}`);
}
