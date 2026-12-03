import { redirect } from "next/navigation";

// ย้ายไป Settings → Master Data → ประเภทย่อย Asset · ลิงก์เก่ายังใช้ได้
export default function AssetSubtypesRedirect() {
  redirect("/settings?tab=master&kind=asset_subtypes");
}
